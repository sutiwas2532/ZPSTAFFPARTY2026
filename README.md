# ROCK AS ONE Seat Finder

Seat finder for the 2026 One Zuellig Pharma Staff Party (4 Dec 2026, QSNCC Ballroom 1-3).

- `public/index.html` is the whole site. It reads the backend Google Sheet
  "ROCK AS ONE Seat Finder Data" (tabs Namelist, Tables, Divisions) on every load,
  and falls back to the snapshot embedded in the page if the sheet cannot be reached.
- Deployed as the Cloudflare Worker `2026staffpartyzuelligpharma` (static assets, see `wrangler.jsonc`).
- To change a table number, edit the backend sheet. Redeploy only to refresh the embedded snapshot or change the page.
