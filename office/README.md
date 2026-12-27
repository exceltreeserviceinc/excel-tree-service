# Excel Tree Service Office — test build

This is a separate private Worker, not a change to the live tree-service site or the chip-drop worker. No customer data is included. Do not merge this branch into main or reuse the chip database. Use only invented test records until the access checks have been verified.

## Setup in Cloudflare
1. Create a new D1 database named `excel-office-test`, and execute `office/schema.sql` in its Console. Put its database ID in `office/wrangler.jsonc` replacing the placeholder.
2. Create a new Worker named `excel-office-test` connected to this branch (`office-management-test`). Use root directory `office`, deploy command `npx wrangler deploy`, no build command, no preview builds. The Wrangler file is intentionally disabled by default. Alternatively deploy that file using the CLI from the repository root with `npx wrangler deploy --config office/wrangler.jsonc`.
3. Add a new custom domain, e.g. `office-test.exceltreeservice.com`. Use a new Cloudflare Access self-hosted application protecting the entire hostname. Set an Allow policy limited to the explicit authorized email(s). Do not choose Everyone.
4. In Worker runtime variables set `ACCESS_TEAM_DOMAIN` to the team's HTTPS cloudflareaccess.com domain, `ACCESS_AUD` to the NEW office application's audience tag, and `ACCESS_EMAILS` to the exact comma-separated authorized emails. Ensure Wrangler deploys preserve dashboard variables (configure keep_vars if required), and set `OFFICE_ENABLED` to `yes` only when ready. The API/app fail closed unless the signed and verified JWT has the correct issuer, audience, expiration and email. Workers.dev and preview URLs are disabled. Do not expose through alternate routes. Do not commit secrets to GitHub.
5. Verify signed-out requests fail; test a disallowed login; test allowed login; save a sample estimate, revise prices, reopen earlier revisions and generate invoice; save payment and check balance; create an arborist report with a few test photos. Inspect PDF previews including long descriptions and photos. Confirm a shared PDF goes to the intended person only. Verify iOS Safari Add to Home Screen and share sheet.

## Design
- The office stores append-only document revisions in D1. Search the latest records by customer name, address, phone, email, document number. Open an older revision without modifying it. Duplicate a record or convert a saved estimate to a new invoice; the source is retained. Amounts are integer cents.
- Client-facing English PDFs include the company logo and contact information; internal notes and actual charge history are not printed. Photos are compressed client-side; four JPEGs per report. Reports currently describe one tree per document.
- The historical record export is private JSON; the current search displays up to 300 matching documents. The application requires connectivity, and does not cache private customer data for offline use.
- Share PDF invokes the device share sheet where supported; it does not send automatically or track recipient delivery. Download and attach as fallback. The web app can be saved to iOS home screen through Safari.
- Blank PDF design proofs are separate from the app's dynamic generator, which lays out content and adds pages as needed. The estimate disclaimer matches the prior template; verify the terms with the owner before live use.
- The test build has not yet been deployed or verified in Cloudflare. Configure an independent production DB and Access application only after staging tests pass.
