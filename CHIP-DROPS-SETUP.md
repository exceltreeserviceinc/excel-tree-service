# Chip Drops — deployment checklist

The current site uses a **Workers Static Assets** project named `excel-tree-service` (not Pages). The update retains its existing asset directory. The production branch stays untouched pending configuration and live tests. Do not submit real customer data before setup.

## 1. Database
In Cloudflare > Storage & databases > D1, create `excel-chip-drops`. Open its console and execute `worker/schema.sql`. Bind it to the existing Worker (Workers & Pages > excel-tree-service > Bindings > Add > D1) as `CHIPS_DB`. Make sure the binding remains present after Git-based deploys: if the deployment replaces dashboard bindings, add the D1 database ID and name to the root wrangler.jsonc `d1_databases` array with binding CHIPS_DB before production deployment. Use a separate database for previews/test.

## 2. Private sign-in
Cloudflare Zero Trust > Access controls > Applications > Add > Self-hosted. Protect **both** /chip-admin* (including /chip-admin and /chip-admin.html) and /api/chips/admin* in the same Access application, on every production host used by Rafael (prefer exceltreeservice.com). Use email one-time PIN and an allow policy for only Rafael and Jenny's actual authorized email addresses. Never add an Everyone/bypass rule. Copy the application's AUD and team domain. The Worker independently validates signatures, issuer, audience, expiry and an email allowlist, including on alternate hosts. Unconfigured access fails closed. Disable or restrict workers.dev and preview URLs for production. 
In Worker settings add variables:
- ACCESS_TEAM_DOMAIN = https://YOUR-TEAM.cloudflareaccess.com
- ACCESS_AUD = application audience tag
- ACCESS_EMAILS = comma-separated authorized email addresses
No customer or login credentials belong in GitHub. Use dashboard values or secrets for these configuration values.

## 3. Public form
Create a Cloudflare Turnstile managed widget for the production domain(s). Add Worker variables TURNSTILE_SITE_KEY and secret TURNSTILE_SECRET (secret type). Configure preview separately if needed. Keep CHIPS_ENABLED unset until tested; set it to **yes** only after D1, Access and Turnstile are configured. Public submissions fail closed otherwise, showing the business phone as a fallback. Verify schema availability too. 
The public form sends only the supplied address (not name, phone, notes) to the US Census address geocoder and retains the request if lookup fails. Addresses may be approximate; the private dashboard provides retry and manual coordinate correction. Use Google Maps directions to verify access. Map tiles are OpenStreetMap standard raster tiles; attribution is displayed and only visible tiles are fetched. Maps can be unavailable under provider limits. GPS is used locally in the dashboard, not saved to D1. Straight-line distance is labeled, not routing mileage.

## 4. Review and deploy
Test locally: `node worker/test.mjs` (Node 22.13+; built-in SQLite, fictional data and mocked network). Run in isolated preview with separate D1 and real widget/Access configuration. Verify that unauthenticated dashboard and API requests on production/preview/workers.dev return no records, unauthorized email is rejected, and no customer data appears in static assets, logs or caching. Submit a fictional address with consent and verify it is listed, pinned if matched, sorted with GPS, call/text/directions links work, Delivered hides one-off requests, regular recipients stay active, archive/reactivate/delete work, and both languages and mobile layout work. Check existing homepage and estimate SMS. Remove fictional records. Only after all checks pass merge/deploy the branch and set CHIPS_ENABLED=yes, then repeat smoke checks. If deployment fails, revert or restore previous Worker version; never delete real D1 data.
 
Dashboard: https://exceltreeservice.com/chip-admin (after Access configured). Bookmark or add to phone home screen. The website's existing /free-wood-chips page becomes the public waiting list. Manual request removal: use dashboard Delete record at customer request; delivered/archived records persist until deleted. Set an internal retention schedule (e.g., review completed records quarterly); do not log request bodies. Maintain access allowlist and revoke former users.
