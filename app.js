const THEME_KEY = "subtrack-theme-v1";
const REMINDER_STORAGE_KEY = "subtrack-reminder-notices-v1";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let supabaseClient = null;
let currentUser = null;
let subscriptions = [];
let currentFilter = "all";
let searchTerm = "";
let authMode = "signin";
let reminderColumnsAvailable = true;
let realtimeChannel = null;

function getSupabaseConfig() {
  return window.SUBTRACK_SUPABASE_CONFIG || {};
}

function getSupabaseConfigError() {
  const config = getSupabaseConfig();
  if (!config.url || !config.key || config.url.includes("YOUR_") || config.key.includes("YOUR_")) {
    return "Add your Supabase Project URL and publishable key to supabase-config.js.";
  }
  try {
    const parsedUrl = new URL(config.url);
    if (parsedUrl.protocol !== "https:") return "Your Supabase Project URL must start with https://.";
    if (parsedUrl.pathname.replace(/\/+$/, "") === "/rest/v1") {
      return "Your Supabase URL includes /rest/v1. Use the Project URL ending in .supabase.co only.";
    }
    if (parsedUrl.pathname !== "/" && parsedUrl.pathname !== "") {
      return "Use the Supabase Project URL ending in .supabase.co, without an extra path.";
    }
  } catch (error) {
    return "Your Supabase Project URL is not valid. Copy the URL from Project Settings > API.";
  }
  return "";
}

function getRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

function setAuthMessage(message = "", type = "") {
  const element = $("#authMessage");
  element.textContent = message;
  element.className = `auth-message ${type}`.trim();
}

function setAuthMode(mode) {
  authMode = mode;
  const isSignUp = mode === "signup";
  $("#authNameField").hidden = !isSignUp;
  $("#authName").required = isSignUp;
  $("#authName").disabled = !isSignUp;
  $("#authEyebrow").textContent = isSignUp ? "CREATE YOUR ACCOUNT" : "PRIVATE ACCOUNT";
  $("#authTitle").textContent = isSignUp ? "Create your SubTrack account" : "Sign in to SubTrack";
  $("#authCopy").textContent = isSignUp
    ? "Create an account to sync your subscriptions across your laptop and phone."
    : "Your subscriptions are securely synced across your laptop and phone.";
  $("#authSubmit").textContent = isSignUp ? "Create account" : "Sign in";
  $("#authSwitch").textContent = isSignUp ? "Already have an account? Sign in" : "Need an account? Sign up";
  $("#authReset").hidden = isSignUp;
  $("#authPassword").autocomplete = isSignUp ? "new-password" : "current-password";
  setAuthMessage();
}

function showSetupMode(message = "") {
  $("#authForm").hidden = true;
  $("#authSwitch").hidden = true;
  $("#authReset").hidden = true;
  $("#setupNotice").hidden = false;
  $("#authEyebrow").textContent = "SETUP REQUIRED";
  $("#authTitle").textContent = "Connect SubTrack first";
  $("#authCopy").textContent = "The login screen is ready, but it needs your Supabase project settings.";
  setAuthMessage(message, "error");
}

function setAuthenticatedView(isAuthenticated) {
  $("#authScreen").hidden = isAuthenticated;
  $("#appShell").hidden = !isAuthenticated;
  $("#accountActions").hidden = !isAuthenticated;
  if (!isAuthenticated) $("#reminderBanner").hidden = true;
  if (isAuthenticated) {
    const name = getUserDisplayName();
    $("#userEmail").textContent = currentUser?.email || "Signed in";
    $("#pageTitle").textContent = `Welcome, ${name}!`;
  }
}

function getUserDisplayName() {
  const metadata = currentUser?.user_metadata || {};
  const savedName = metadata.full_name || metadata.name;
  if (savedName && String(savedName).trim()) return String(savedName).trim();
  const emailName = currentUser?.email?.split("@")[0];
  return emailName || "there";
}

function friendlyAuthError(error) {
  const message = error?.message || "Something went wrong. Please try again.";
  if (message.toLowerCase().includes("invalid login credentials")) return "Email or password is incorrect.";
  if (message.toLowerCase().includes("user already registered")) return "An account with this email already exists. Try signing in.";
  if (message.toLowerCase().includes("email rate limit exceeded")) return "Supabase has reached its email-sending limit. Wait before trying again, or configure custom SMTP in Supabase for more sign-ups.";
  return message;
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!supabaseClient) return;
  const email = $("#authEmail").value.trim();
  const password = $("#authPassword").value;
  const name = $("#authName").value.trim();
  const button = $("#authSubmit");
  button.disabled = true;
  setAuthMessage(authMode === "signup" ? "Creating your account…" : "Signing you in…");

  try {
    const result = authMode === "signup"
      ? await supabaseClient.auth.signUp({ email, password, options: { emailRedirectTo: getRedirectUrl(), data: { full_name: name } } })
      : await supabaseClient.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (authMode === "signup" && !result.data.session) {
      setAuthMessage("Account created. Check your email to confirm your account, then sign in.", "success");
    } else {
      setAuthMessage("Signed in successfully.", "success");
    }
  } catch (error) {
    setAuthMessage(friendlyAuthError(error), "error");
  } finally {
    button.disabled = false;
  }
}

async function resetPassword() {
  if (!supabaseClient) return;
  const email = $("#authEmail").value.trim();
  if (!email) {
    setAuthMessage("Enter your email address first, then choose Forgot password.", "error");
    $("#authEmail").focus();
    return;
  }
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: getRedirectUrl() });
  setAuthMessage(error ? friendlyAuthError(error) : "Password reset instructions sent. Check your email.", error ? "error" : "success");
}

function mapDatabaseSubscription(row) {
  return {
    id: row.id,
    name: row.name,
    price: Number(row.amount),
    cycle: row.cycle,
    nextDate: row.next_date,
    category: row.category || "Other",
    notes: row.notes || "",
    active: row.active !== false,
    reminderEnabled: row.reminder_enabled !== false,
    reminderDaysBefore: Number(row.reminder_days_before || 2)
  };
}

async function loadCloudSubscriptions() {
  let { data, error } = await supabaseClient
    .from("subscriptions")
    .select("id, name, amount, cycle, next_date, category, notes, active, reminder_enabled, reminder_days_before")
    .order("next_date", { ascending: true });
  if (error && /reminder_enabled|reminder_days_before|does not exist/i.test(error.message || "")) {
    reminderColumnsAvailable = false;
    ({ data, error } = await supabaseClient
      .from("subscriptions")
      .select("id, name, amount, cycle, next_date, category, notes, active")
      .order("next_date", { ascending: true }));
  } else if (!error) {
    reminderColumnsAvailable = true;
  }
  if (error) throw error;
  subscriptions = (data || []).map(mapDatabaseSubscription);
}

async function handleSession(session) {
  currentUser = session?.user || null;
  if (!currentUser) {
    if (realtimeChannel && supabaseClient) {
      void supabaseClient.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    subscriptions = [];
    setAuthenticatedView(false);
    return;
  }
  try {
    await loadCloudSubscriptions();
    setAuthenticatedView(true);
    render();
    subscribeToLiveUpdates();
  } catch (error) {
    setAuthenticatedView(false);
    setAuthMessage(`Could not load your subscriptions: ${friendlyAuthError(error)}`, "error");
  }
}

function subscribeToLiveUpdates() {
  if (!supabaseClient || !currentUser) return;
  if (realtimeChannel) void supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient
    .channel(`subtrack-subscriptions-${currentUser.id}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "subscriptions",
      filter: `user_id=eq.${currentUser.id}`
    }, async () => {
      try {
        await loadCloudSubscriptions();
        render();
      } catch (error) {
        console.warn("SubTrack live update could not refresh subscriptions.", error);
      }
    })
    .subscribe();
}

async function refreshCloudData() {
  if (!currentUser) return;
  try {
    await loadCloudSubscriptions();
    render();
  } catch (error) {
    console.warn("SubTrack could not refresh subscriptions.", error);
  }
}

function formatMoney(amount) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

function parseDate(dateString) {
  return new Date(`${dateString}T12:00:00`);
}

function formatDate(dateString, options = { month: "short", day: "numeric" }) {
  if (!dateString) return "—";
  return new Intl.DateTimeFormat(undefined, options).format(parseDate(dateString));
}

function formatToday() {
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
}

function monthlyEquivalent(item) {
  if (item.cycle === "yearly") return Number(item.price) / 12;
  if (item.cycle === "weekly") return Number(item.price) * 52 / 12;
  return Number(item.price);
}

function daysUntilDue(dateString) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = parseDate(dateString);
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  return Math.round((dueDay - today) / 86400000);
}

function getDueReminders() {
  return subscriptions
    .filter((item) => item.active && item.reminderEnabled !== false && item.nextDate)
    .map((item) => ({ ...item, daysUntil: daysUntilDue(item.nextDate) }))
    .filter((item) => item.daysUntil >= 0 && item.daysUntil <= (item.reminderDaysBefore || 2))
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

function reminderTimingText(item) {
  if (item.daysUntil === 0) return "due today";
  if (item.daysUntil === 1) return "due tomorrow";
  return `due in ${item.daysUntil} days`;
}

function updateNotificationButton(reminderCount = 0) {
  const button = $("#notificationButton");
  const supported = "Notification" in window;
  const permission = supported ? Notification.permission : "unsupported";
  button.disabled = !supported;
  button.classList.toggle("has-reminders", reminderCount > 0);
  button.textContent = reminderCount > 0 ? "♢" : "♢";
  button.title = permission === "granted" ? "Payment notifications are enabled" : "Enable payment reminders";
  button.setAttribute("aria-label", button.title);
}

function updateReminderBanner() {
  const banner = $("#reminderBanner");
  const reminders = getDueReminders();
  updateNotificationButton(reminders.length);
  if (!currentUser || reminders.length === 0) {
    banner.hidden = true;
    return reminders;
  }
  const first = reminders[0];
  $("#reminderTitle").textContent = reminders.length === 1
    ? `${first.name} is ${reminderTimingText(first)}`
    : `${reminders.length} payments are coming up`;
  $("#reminderText").textContent = reminders.length === 1
    ? `${formatMoney(first.price)} ${first.cycle === "yearly" ? "yearly" : "monthly"}. Your reminder is set for 2 days before the due date.`
    : `${reminders.map((item) => item.name).slice(0, 2).join(" and ")}${reminders.length > 2 ? " and more" : ""} have reminders within the next 2 days.`;
  const enableButton = $("#enableNotificationsButton");
  const permission = "Notification" in window ? Notification.permission : "unsupported";
  enableButton.disabled = permission === "granted" || permission === "denied" || permission === "unsupported";
  enableButton.textContent = permission === "granted" ? "Notifications on" : permission === "denied" ? "Notifications blocked" : "Enable notifications";
  banner.hidden = false;
  return reminders;
}

function notifyUpcomingReminders(reminders) {
  if (!currentUser || !("Notification" in window) || Notification.permission !== "granted" || reminders.length === 0) return;
  const storageKey = `${REMINDER_STORAGE_KEY}-${currentUser.id}`;
  let sent = {};
  try { sent = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch (error) { sent = {}; }
  reminders.forEach((item) => {
    const reminderKey = `${item.id}:${item.nextDate}`;
    if (sent[reminderKey]) return;
    new Notification(`Payment reminder: ${item.name}`, {
      body: `${formatMoney(item.price)} is ${reminderTimingText(item)}.`,
      icon: "./icon.svg",
      tag: reminderKey
    });
    sent[reminderKey] = new Date().toISOString();
  });
  const entries = Object.entries(sent).slice(-100);
  localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(entries)));
}

async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    window.alert("Your browser does not support notifications. The reminder banner will still appear when you open SubTrack.");
    return;
  }
  const permission = await Notification.requestPermission();
  const reminders = updateReminderBanner();
  if (permission === "granted") notifyUpcomingReminders(reminders);
}

function getInitials(name) {
  return name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
}

function getIconStyle(item) {
  const palettes = [
    ["#ece9ff", "#6655ef"], ["#ffe3d7", "#c45e43"], ["#dff4ed", "#218263"],
    ["#e3efff", "#3d77bd"], ["#fff0c9", "#ab7c15"], ["#f0e4fb", "#9453bc"]
  ];
  const index = [...item.name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % palettes.length;
  return `background:${palettes[index][0]};color:${palettes[index][1]}`;
}

function renderStats() {
  const active = subscriptions.filter((item) => item.active);
  const monthly = active.reduce((sum, item) => sum + monthlyEquivalent(item), 0);
  const yearly = monthly * 12;
  const paused = subscriptions.length - active.length;
  const next = active.filter((item) => item.nextDate).sort((a, b) => parseDate(a.nextDate) - parseDate(b.nextDate))[0];

  $("#monthlyTotal").textContent = formatMoney(monthly);
  $("#yearlyTotal").textContent = formatMoney(yearly);
  $("#activeCount").textContent = active.length;
  $("#pausedCount").textContent = `${paused} paused`;
  $("#nextPaymentDate").textContent = next ? formatDate(next.nextDate) : "—";
  $("#nextPaymentName").textContent = next ? next.name : "Nothing due soon";
  $("#todayLabel").textContent = formatToday();
  $("#allCount").textContent = subscriptions.length;
  $("#activeTabCount").textContent = active.length;
  $("#pausedTabCount").textContent = paused;
  $("#monthlyTrend").textContent = active.length ? `${active.length} active recurring ${active.length === 1 ? "service" : "services"}` : "No active subscriptions";
}

function getVisibleSubscriptions() {
  return subscriptions.filter((item) => {
    const matchesFilter = currentFilter === "all" || (currentFilter === "active" ? item.active : !item.active);
    const haystack = `${item.name} ${item.category} ${item.notes || ""}`.toLowerCase();
    return matchesFilter && haystack.includes(searchTerm.toLowerCase());
  });
}

function renderSubscriptions() {
  const list = $("#subscriptionList");
  const visible = getVisibleSubscriptions();
  list.innerHTML = visible.map((item) => `
    <article class="subscription-row ${item.active ? "" : "is-paused"}" data-id="${item.id}">
      <div class="service-info">
        <div class="service-icon" style="${getIconStyle(item)}">${getInitials(item.name)}</div>
        <div class="service-copy">
          <div class="service-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
          <div class="service-note" title="${escapeHtml(item.notes || "No notes")}">${escapeHtml(item.notes || "No notes")}</div>
        </div>
      </div>
      <div class="row-category"><span class="category-pill">${escapeHtml(item.category)}</span></div>
      <div class="row-date"><div class="cell-label">NEXT PAYMENT</div><div class="cell-value">${formatDate(item.nextDate)}</div></div>
      <div class="row-price price-info"><div><div class="price-value">${formatMoney(item.price)}</div><div class="price-cycle">per ${item.cycle === "yearly" ? "year" : item.cycle === "weekly" ? "week" : "month"}</div></div></div>
      <div class="row-status"><span class="status-pill ${item.active ? "" : "paused"}">${item.active ? "Active" : "Paused"}</span></div>
      <div class="row-actions"><button class="row-action edit-action" type="button" title="Edit ${escapeHtml(item.name)}" aria-label="Edit ${escapeHtml(item.name)}">✎</button><button class="row-action delete-action" type="button" title="Delete ${escapeHtml(item.name)}" aria-label="Delete ${escapeHtml(item.name)}">×</button></div>
    </article>
  `).join("");

  $("#emptyState").hidden = visible.length > 0;
  list.hidden = visible.length === 0;
  $$(".edit-action").forEach((button) => button.addEventListener("click", () => openModal(button.closest(".subscription-row").dataset.id)));
  $$(".delete-action").forEach((button) => button.addEventListener("click", () => deleteSubscription(button.closest(".subscription-row").dataset.id)));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]));
}

function render() {
  renderStats();
  renderSubscriptions();
  updateReminderBanner();
}

function openModal(id = null) {
  const item = subscriptions.find((subscription) => subscription.id === id);
  $("#subscriptionForm").reset();
  $("#subscriptionId").value = item?.id || "";
  $("#modalEyebrow").textContent = item ? "EDIT ENTRY" : "NEW ENTRY";
  $("#modalTitle").textContent = item ? "Edit subscription" : "Add subscription";
  $("#deleteButton").hidden = !item;
  $("#nameInput").value = item?.name || "";
  $("#priceInput").value = item?.price ?? "";
  $("#cycleInput").value = item?.cycle || "monthly";
  $("#dateInput").value = item?.nextDate || new Date().toISOString().slice(0, 10);
  $("#categoryInput").value = item?.category || "Entertainment";
  $("#notesInput").value = item?.notes || "";
  $("#activeInput").checked = item ? item.active : true;
  $("#reminderInput").checked = item ? item.reminderEnabled !== false : true;
  $("#modalBackdrop").hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => $("#nameInput").focus(), 30);
}

function closeModal() {
  $("#modalBackdrop").hidden = true;
  document.body.style.overflow = "";
}

async function saveFromForm(event) {
  event.preventDefault();
  if (!currentUser) return;
  const id = $("#subscriptionId").value;
  const payload = {
    name: $("#nameInput").value.trim(),
    amount: Number($("#priceInput").value),
    cycle: $("#cycleInput").value,
    next_date: $("#dateInput").value,
    category: $("#categoryInput").value,
    notes: $("#notesInput").value.trim(),
    active: $("#activeInput").checked,
    reminder_enabled: $("#reminderInput").checked,
    reminder_days_before: 2
  };
  const databasePayload = reminderColumnsAvailable
    ? payload
    : (({ reminder_enabled, reminder_days_before, ...legacyPayload }) => legacyPayload)(payload);
  try {
    const query = id
      ? supabaseClient.from("subscriptions").update(databasePayload).eq("id", id).eq("user_id", currentUser.id).select().single()
      : supabaseClient.from("subscriptions").insert({ ...databasePayload, user_id: currentUser.id }).select().single();
    const { error } = await query;
    if (error) throw error;
    closeModal();
    await loadCloudSubscriptions();
    render();
  } catch (error) {
    window.alert(`Could not save subscription: ${friendlyAuthError(error)}`);
  }
}

async function deleteSubscription(id) {
  const item = subscriptions.find((subscription) => subscription.id === id);
  if (!item || !window.confirm(`Delete ${item.name}?`)) return;
  try {
    const { error } = await supabaseClient.from("subscriptions").delete().eq("id", id).eq("user_id", currentUser.id);
    if (error) throw error;
    closeModal();
    await loadCloudSubscriptions();
    render();
  } catch (error) {
    window.alert(`Could not delete subscription: ${friendlyAuthError(error)}`);
  }
}

function exportData() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), currency: "INR", subscriptions }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "subtrack-backup.json";
  link.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file || !currentUser) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      const imported = Array.isArray(parsed) ? parsed : parsed.subscriptions;
      if (!Array.isArray(imported)) throw new Error("Invalid format");
      const rows = imported.map((item) => ({
        user_id: currentUser.id,
        name: String(item.name || "Untitled subscription").trim(),
        amount: Number(item.price ?? item.amount ?? 0),
        cycle: item.cycle || "monthly",
        next_date: item.nextDate || item.next_date || new Date().toISOString().slice(0, 10),
        category: item.category || "Other",
        notes: item.notes || "",
        active: item.active !== false,
        reminder_enabled: item.reminderEnabled !== false,
        reminder_days_before: Number(item.reminderDaysBefore || 2)
      }));
      const databaseRows = reminderColumnsAvailable
        ? rows
        : rows.map(({ reminder_enabled, reminder_days_before, ...legacyRow }) => legacyRow);
      const { error } = await supabaseClient.from("subscriptions").insert(databaseRows);
      if (error) throw error;
      await loadCloudSubscriptions();
      render();
      window.alert(`Imported ${rows.length} subscription${rows.length === 1 ? "" : "s"}.`);
    } catch (error) {
      window.alert(`That file could not be imported: ${friendlyAuthError(error)}`);
    }
    event.target.value = "";
  };
  reader.readAsText(file);
}

function toggleTheme() {
  const isDark = document.body.classList.toggle("dark");
  localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  $("#themeToggle").textContent = isDark ? "☀" : "☾";
}

async function init() {
  if (localStorage.getItem(THEME_KEY) === "dark") {
    document.body.classList.add("dark");
    $("#themeToggle").textContent = "☀";
  }

  $("#authForm").addEventListener("submit", handleAuthSubmit);
  $("#authSwitch").addEventListener("click", () => setAuthMode(authMode === "signin" ? "signup" : "signin"));
  $("#authReset").addEventListener("click", resetPassword);
  $("#logoutButton").addEventListener("click", async () => { await supabaseClient.auth.signOut(); });
  $("#addSubscriptionTop").addEventListener("click", () => openModal());
  $("#emptyAddButton").addEventListener("click", () => openModal());
  $("#closeModal").addEventListener("click", closeModal);
  $("#cancelButton").addEventListener("click", closeModal);
  $("#modalBackdrop").addEventListener("click", (event) => { if (event.target === $("#modalBackdrop")) closeModal(); });
  $("#subscriptionForm").addEventListener("submit", saveFromForm);
  $("#deleteButton").addEventListener("click", () => deleteSubscription($("#subscriptionId").value));
  $("#searchInput").addEventListener("input", (event) => { searchTerm = event.target.value; renderSubscriptions(); });
  $$(".filter-tab").forEach((button) => button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;
    $$(".filter-tab").forEach((tab) => { tab.classList.toggle("is-active", tab === button); tab.setAttribute("aria-selected", tab === button ? "true" : "false"); });
    renderSubscriptions();
  }));
  $("#exportButton").addEventListener("click", exportData);
  $("#importButton").addEventListener("click", () => $("#importInput").click());
  $("#importInput").addEventListener("change", importData);
  $("#themeToggle").addEventListener("click", toggleTheme);
  $("#notificationButton").addEventListener("click", requestNotificationPermission);
  $("#enableNotificationsButton").addEventListener("click", requestNotificationPermission);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("#modalBackdrop").hidden) closeModal(); });
  window.addEventListener("focus", () => { void refreshCloudData(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void refreshCloudData(); });

  const configError = getSupabaseConfigError();
  if (configError) {
    showSetupMode(configError);
    return;
  }
  if (!window.supabase?.createClient) {
    showSetupMode("The Supabase library could not load. Check your internet connection and reload.");
    return;
  }

  const config = getSupabaseConfig();
  supabaseClient = window.supabase.createClient(config.url, config.key);
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    showSetupMode(friendlyAuthError(error));
    return;
  }
  await handleSession(data.session);
  supabaseClient.auth.onAuthStateChange((_event, session) => { void handleSession(session); });

  notifyUpcomingReminders(getDueReminders());

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init();
