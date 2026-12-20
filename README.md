# SubTrack

SubTrack is a responsive, installable subscription tracker that runs in a browser on a laptop or mobile phone.

All pricing is displayed and entered in Indian rupees (₹ / INR).

## Included

- Monthly equivalent, yearly projection, active count, and next-payment summary
- Add, edit, pause, and delete subscriptions
- Search plus All / Active / Paused filters
- Dark mode
- JSON export/import for backups or moving data between devices
- PWA support for installing it from a mobile browser
- Offline app-shell caching after the first load

## Run locally

Because browsers restrict service workers on `file://` pages, serve this folder from a small local web server. For example, with Python installed:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` on the laptop. To open it on a phone on the same Wi-Fi network, use the laptop's local IP address instead of `localhost`.

## Put it online

Upload the contents of this folder to any static host such as GitHub Pages, Netlify, or Vercel. Open the resulting HTTPS URL on both devices, then use Export on one device and Import on the other if you want to copy your current data. For automatic cross-device syncing, a small authenticated backend would need to be added later; this version intentionally keeps data private in each browser's local storage.
