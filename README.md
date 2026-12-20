# SubTrack

SubTrack is a responsive, installable subscription tracker with INR pricing, email/password login, and cloud-synced data for multiple users.

## What changed for multi-user support

- Supabase Auth provides account creation, sign-in, email confirmation, and password reset.
- Supabase Postgres stores subscriptions in the cloud.
- Row Level Security ensures each user can only read and edit their own rows.
- Export and import operate on the signed-in user's cloud data.
- Each subscription can trigger an in-app reminder and optional browser notification 2 days before payment.

Browser notifications are checked when the signed-in app is open or reopened. For reminders while the app is completely closed, add a scheduled Supabase Edge Function/email or web-push service later.

## One-time Supabase setup

1. Create a project at [supabase.com](https://supabase.com/).
2. Open **SQL Editor** in the Supabase dashboard.
3. Open `supabase-schema.sql` from this folder, copy its full contents, paste it into SQL Editor, and click **Run**.
4. In Supabase, open **Project Settings > API** and copy:
   - **Project URL**
   - **Publishable key** (older dashboards may label this the `anon` key)
5. Open `supabase-config.js` and replace the two placeholder values:

```javascript
window.SUBTRACK_SUPABASE_CONFIG = {
  url: "https://your-project.supabase.co",
  key: "your-publishable-key"
};
```

Use only the publishable/anon key in this file. Never put a `service_role` key in browser code or GitHub.

## Configure email login

In Supabase, open **Authentication > URL Configuration** and set:

- **Site URL** to your GitHub Pages address, for example `https://arnabdas29.github.io/subtrack/`
- Add that same address under **Redirect URLs**

Email/password authentication is enabled by default for hosted Supabase projects. Email confirmation can remain enabled so users verify their email before signing in.

## Publish on GitHub Pages

Upload all files in this folder to the root of a GitHub repository. Then open **Repository Settings > Pages** and select:

- **Source:** Deploy from a branch
- **Branch:** `main`
- **Folder:** `/ (root)`

After GitHub publishes the site, open the URL on your laptop and phone. Each user can create their own account and access their own subscriptions from either device.

## Local testing

Because authentication and service workers need a web origin, serve this folder instead of opening `index.html` directly:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`. For a phone on the same Wi-Fi network, use the laptop's local IP address and port `8000`.

## Shared household lists

The current database model gives every user a private list. A shared household mode can be added later with `households` and `household_members` tables.
