const STORAGE_KEY = "subtrack-subscriptions-v1";
const THEME_KEY = "subtrack-theme-v1";
const INR_MIGRATION_KEY = "subtrack-inr-migration-v1";

const starterSubscriptions = [
  { id: "netflix", name: "Netflix", price: 649, cycle: "monthly", nextDate: "2026-12-28", category: "Entertainment", notes: "Standard plan", active: true },
  { id: "youtube", name: "YouTube Premium", price: 149, cycle: "monthly", nextDate: "2027-01-03", category: "Entertainment", notes: "Ad-free videos + Music", active: true },
  { id: "spotify", name: "Spotify", price: 119, cycle: "monthly", nextDate: "2027-01-08", category: "Music", notes: "Individual plan", active: true },
  { id: "icloud", name: "iCloud+", price: 99, cycle: "monthly", nextDate: "2027-01-14", category: "Cloud & storage", notes: "200 GB storage", active: true },
  { id: "notion", name: "Notion", price: 800, cycle: "yearly", nextDate: "2027-02-02", category: "Productivity", notes: "Plus plan", active: true },
  { id: "gym", name: "Local Gym", price: 2499, cycle: "monthly", nextDate: "2026-12-25", category: "Fitness", notes: "Membership", active: false }
];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let subscriptions = loadSubscriptions();
let currentFilter = "all";
let searchTerm = "";

function loadSubscriptions() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return starterSubscriptions;
    let parsed = JSON.parse(saved);
    if (localStorage.getItem(INR_MIGRATION_KEY) !== "done") {
      const oldSamplePrices = { netflix: 15.49, youtube: 13.99, spotify: 11.99, icloud: 2.99, notion: 96, gym: 29 };
      const inrSamplePrices = { netflix: 649, youtube: 149, spotify: 119, icloud: 99, notion: 800, gym: 2499 };
      parsed = parsed.map((item) => oldSamplePrices[item.id] === Number(item.price) ? { ...item, price: inrSamplePrices[item.id] } : item);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      localStorage.setItem(INR_MIGRATION_KEY, "done");
    }
    return parsed;
  } catch (error) {
    return starterSubscriptions;
  }
}

function saveSubscriptions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(subscriptions));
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
  $("#modalBackdrop").hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => $("#nameInput").focus(), 30);
}

function closeModal() {
  $("#modalBackdrop").hidden = true;
  document.body.style.overflow = "";
}

function saveFromForm(event) {
  event.preventDefault();
  const id = $("#subscriptionId").value || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const entry = {
    id,
    name: $("#nameInput").value.trim(),
    price: Number($("#priceInput").value),
    cycle: $("#cycleInput").value,
    nextDate: $("#dateInput").value,
    category: $("#categoryInput").value,
    notes: $("#notesInput").value.trim(),
    active: $("#activeInput").checked
  };
  const existingIndex = subscriptions.findIndex((item) => item.id === id);
  if (existingIndex >= 0) subscriptions[existingIndex] = entry;
  else subscriptions.unshift(entry);
  saveSubscriptions();
  closeModal();
  render();
}

function deleteSubscription(id) {
  const item = subscriptions.find((subscription) => subscription.id === id);
  if (!item || !window.confirm(`Delete ${item.name}?`)) return;
  subscriptions = subscriptions.filter((subscription) => subscription.id !== id);
  saveSubscriptions();
  closeModal();
  render();
}

function exportData() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), subscriptions }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "subtrack-backup.json";
  link.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const imported = Array.isArray(parsed) ? parsed : parsed.subscriptions;
      if (!Array.isArray(imported)) throw new Error("Invalid format");
      subscriptions = imported.map((item) => ({ ...item, id: item.id || `${Date.now()}-${Math.random()}` }));
      saveSubscriptions();
      render();
      window.alert(`Imported ${subscriptions.length} subscription${subscriptions.length === 1 ? "" : "s"}.`);
    } catch (error) {
      window.alert("That file could not be imported. Please use a SubTrack JSON backup.");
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

function init() {
  if (localStorage.getItem(THEME_KEY) === "dark") {
    document.body.classList.add("dark");
    $("#themeToggle").textContent = "☀";
  }
  render();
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
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("#modalBackdrop").hidden) closeModal(); });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init();
