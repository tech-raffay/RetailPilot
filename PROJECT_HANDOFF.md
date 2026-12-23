# RetailPilot project handoff

Updated 23 December 2026. This file summarizes the repository and known next steps for a future developer or AI agent. Treat source code and current test results as authoritative when details differ.

## Project

RetailPilot is a retail management web app for independent shops. The demo workspace is Northline Outfitters, a fictional two store business. The app supports separate business workspaces and per workspace roles. Repository: `tech-raffay/RetailPilot`, branch `main`.

## Run and verify

- Requires Node.js 22.13 or later.
- `npm ci` installs development dependencies.
- `npm start` runs the local server. Open `http://127.0.0.1:4173/welcome.html` for the demo and plans, or the root for the workspace.
- Local SQLite data is in ignored `.retailpilot/retail.sqlite`. Set `RETAILPILOT_DATA_DIR` to change it.
- `npm test` runs API and business logic tests.
- `npm run test:e2e` runs Playwright browser tests, requiring Chromium.
- `npm run build` builds the Cloudflare Worker bundle under ignored `dist/`.
- `npm run backup` creates a checked SQLite snapshot. Stop the server before copying/restoring the whole data directory.
- Never commit `.env.local`, database files, Stripe keys, webhook secrets or email credentials.

## Implemented product areas

- Business workspaces, owner/manager/cashier access, staff invitations and plan limits.
- Product catalog, variant/barcode lookup, CSV catalog import, inventory across stores, adjustments, low stock alerts and purchasing/receiving.
- POS checkout, VAT and discounts, receipts, order history, returns and stock restoration.
- Customers, customer purchase history and opt-in loyalty points/rewards.
- Reports, date/store filters and CSV exports.
- Optional online click and collect storefront using shared inventory. Guest checkout and store pickup/collection are supported.
- Stripe test Checkout for connected merchant accounts, signature-verified webhooks, pending stock reservations, expiry handling, refunds, deduplication and plan subscription billing configuration.
- Resend transactional receipts, low stock alerts, invitations and an email delivery queue.
- Meta WhatsApp Business Cloud API delivery (`src/whatsapp.js`, `drizzle/0003_whatsapp_outbox.sql`): durable `whatsapp_outbox` queue for POS sale receipts (cash & settled Stripe) and owner low-stock alerts, E.164 / UK mobile normalization, backoff retries, GDPR customer-removal cleanup, signed Meta webhook status tracking (`GET/POST /api/whatsapp/webhook`), and Owner **Settings → WhatsApp delivery** status & alert phone configuration.
- Platform operator business directory at `/platform.html`. Access requires exact trusted principal IDs in the server side `RETAILPILOT_PLATFORM_ADMINS` allowlist. Directory shows business identity, plan/billing, aggregate usage counts and access state. Demo workspaces are excluded. The allowlist defaults empty.
- Platform operator workspace suspension and reactivation (`POST /api/platform/businesses/:id/suspend` with a required `reason`, and `/reactivate`). Same-origin and allowlist checks apply. Stored as `suspension {at, by, reason}` in the workspace document and audited. While suspended: workspace API, switching, invitation acceptance and storefront are blocked with error code `workspace_suspended`; logout and identity still work; records, billing state and Stripe webhooks are untouched. Demo workspaces cannot be suspended. Suspension does not cancel Stripe subscriptions.
- Local development auth and isolated demo sessions.

The product requirements document remains the broader scope reference. Check it in Downloads or the original conversation if available. Do not assume every PRD item is completed just because a similar feature exists.

## Current release / verification facts

- Forecast release checks passed 36 logic and API tests and 28 Chromium journeys. The Worker bundle with temporary SQLite suggested 11 units of OXF-001 at Manchester, rejected a duplicate purchase from stale data and showed 15 on hand after receipt. Hosted D1 verification remains open.

- Inventory → Forecast (`/#inventory/forecast`) uses `public/demand.js` for per-store demand, days of cover, inactive stock and reorder estimates. `public/forecast.js` renders the filters, weekly sales, CSV and purchase order review. See README for formula and assumptions. The existing purchase endpoint checks the submitted on-hand, incoming and buffer values inside the revision retry loop. No supplier notification is sent.

- The offline register release passed 33 backend tests and 25 Chromium journeys with 94.63% backend line coverage. Tests include multiple offline sales, lost responses, workspace changes, insufficient stock and price conflicts with manual retry. Worker build passed. Hosted deployment is unverified.

- The open register can queue walk-in cash sales during outages. See `public/offline.js`, `registerSale` in `src/api.js` and `tests/browser/offline.spec.js`. Local storage is scoped by workspace and staff account, with Web Locks for concurrent tabs. The server revalidates stock, line prices, VAT and totals, then deduplicates by checkout key. Search Orders with a provisional cash reference. Server posting time drives reports. The original device time is stored as `registeredAt`.
- The authenticated app still needs a connection to start or reload. Clearing browser data loses unconfirmed local sales. Cash queue entries include product and tender details. Customer profiles, card payments, loyalty and digital receipt requests require connectivity. Test demo sync before its session expires.

- Owners and managers can upload a photo per variant. The browser resizes it in `public/product-photo.js`. The API stores JPEG bytes separately and updates the product reference in the same database batch. Apply `drizzle/0004_product_images.sql` before hosting this Worker. Local SQLite applies it automatically.
- Paid and refunded orders support branded A4 invoices through the browser print dialog in `public/invoice.js`. Branding comes from current storefront settings. New checkouts record VAT mode and older orders infer it from their totals. Local verification passed 32 backend tests and 20 Chromium journeys. A separate 56-line print check preserved the last item and totals across four pages.
- Reports now compare periods, filter by sales channel and show weekday and payment breakdowns. Product rows and exports reconcile to the paid total. Products supports Code 128 label printing. An independent decoder read all 18 jacket codes from a two-page PDF. Physical printer and scanner testing remains open.

- On 23 December, direct read-only provider checks confirmed all three sandbox recurring prices, an active billing portal configuration, a paid Starter checkout and an active subscription. The connected merchant reported overdue requirements and disabled charges. The storefront sessions found were expired and unpaid. No enabled Stripe webhook endpoint ending in `/api/stripe/webhook` appeared in the endpoint list checked. Verify forwarding or a hosted destination before the next payment.
- Meta returned OAuth 190/463 for the expired WhatsApp token. The local verify token and app secret were absent. After replacement, use Settings → Payments → Check connections, then confirm callback delivery and test one receipt with permission.
- Owners can customize the storefront headline, HTTPS logo and colour. After the branding and diagnostics changes, 31 backend tests and 16 browser journeys passed, with 96.84% backend line coverage. Worker build passed.

- On 23 December the local suite passed 30 backend tests and 16 Chromium journeys. Node 24 reported 97.45% line and 84.02% branch coverage across src/*.js. The Worker built successfully. The local stock check reported zero alerts across two business workspaces with a single variant between them.
- The POS now releases stock after a definitive first Stripe session rejection. Ambiguous retries retain reservations. Billing handles delayed successful Checkout payments. These scenarios use provider fixtures.
- The [Docker job for 1c4fda9](https://github.com/tech-raffay/RetailPilot/actions/runs/51365133877) passed on GitHub Actions. It built the image, waited for database readiness, created a demo and reopened it after replacing the container. Docker was unavailable on the local Windows machine.
- The bundled Worker ran against a temporary SQLite fixture. Selling two London jackets reduced stock from 10 to 8. A checked backup reopened at 8 and a refund restored 10. Hosted D1 recovery remains unverified.
- Five local Chromium samples with the in-memory demo and fallback fonts measured 28–586 ms from navigation to the dashboard heading and 64–97 ms for Add one through two animation frames. Recheck on a deployed instance under realistic load.
- WhatsApp integration landed in 0e19abb and still needs a real Meta delivery check with a consenting recipient.
- WhatsApp UI was smoke tested with Playwright against an isolated temporary database on port 4177: Settings → WhatsApp delivery status modal, saving alert phone, POS checkout WhatsApp receipt checkbox, and queued receipt count update.
- Workspace suspension/reactivation was added on 6 December 2026 in `1d8faa9`.
- Suspension UI was smoke tested with Playwright against an isolated temporary database on port 4176: operator suspend dialog with required reason, directory status at desktop and mobile width, merchant blocked with a support message, reactivation and merchant access restored.
- In this Windows shell, `http_proxy` is set; Playwright's local web server check needs `NO_PROXY=127.0.0.1,localhost` or it reports port 4174 as already used.
- Before that, the last commit was `5c216b6` (platform business directory).
- Platform directory was additionally smoke tested against an isolated local database. Operator sign in, successful usage counts, search, mobile width, protected reserved signup and denial for a regular account worked.
- An earlier isolated connected Stripe sandbox verification did complete a £1 GBP POS payment, signed webhook settlement, receipt queueing, full refund and stock restoration. This was recorded in README on 23 November 2026.
- A separate later manual Stripe Checkout experiment was still open/unpaid at last check on 24 November 2026. Its verifier was temporary and did not represent a production order. Because the test flow is stale, recheck before resuming it. Never report payment success without checking the Stripe session and local order record.
- Local app was restarted at `http://127.0.0.1:4175` after the last code change. Availability is not guaranteed after machine restart.
- Check current GitHub Actions and hosting separately. The latest hosted revision is unconfirmed.

## Known work remaining

### Product / platform

1. Prepare an isolated public demo with synthetic records and disabled external sends. Review public access and the Worker source ZIP route before publishing. Confirm the mobile case study, demo reset and checkout on the deployed URL.
2. The owner paused Stripe storefront testing. Use demo checkout for portfolio work. WhatsApp delivery still needs a valid token and an authorized recipient. Check daily backups, recovery drills and alerts before onboarding paying shops.
3. Measure hosted dashboard and cart latency against the PRD, check accessibility, and add structured request IDs and monitoring. Indexed order and inventory tables are the priority if workspace documents become a bottleneck.
4. For client customization, prioritize white-label branding and custom domains. Later options include seasonal demand models, offline startup on trusted devices and terminal support. Evaluate Redis for shared rate limits when there are multiple app instances. Existing SQL outboxes support delivery retries.

### User supplied provider configuration

- The merchant previously connected a Stripe test account and provided rotated test credentials. Secrets were entered locally in `.env.local`. Do not repeat, print, commit, or request secret values.
- The user created a Cloudflare account but asked to skip creating/exporting a D1 database export and move on.
- Resend was configured, and the user received one test receipt successfully.
- A test storefront purchase was started, but the later session expired or remained unpaid. If this test still matters, create a fresh isolated test checkout only after verifying available local env and webhook state. Do not reuse an expired checkout.

## Architecture map

- `src/api.js`: API routing, authentication/tenant checks and business endpoint orchestration.
- `src/business.js`, `src/catalog.js`, `src/catalog-import.js`: shop logic, sample data/plans and import validation.
- `src/payments.js`, `src/email.js`: Stripe and transactional email integration.
- `scripts/dev.mjs`: local HTTP server, local authentication and static assets.
- `scripts/local-db.mjs`, `drizzle/`: SQLite adapter and schema.
- `public/`: browser application. Main views and interaction code are split across JS modules; `platform.html` and `platform.js` implement the operator directory.
- `scripts/retail.test.mjs`: API/logic acceptance coverage.
- `tests/browser/retail.spec.js`: Playwright product journeys.
- `scripts/build.mjs`: bundles source and static assets into the Worker in `dist/server/index.js`.

## Security and data boundaries

- Workspaces and records are tenant scoped. Preserve server-side authorization for every new route and action.
- Platform operator IDs are explicit principals, not shop owner roles. Do not infer super admin rights from tenant membership.
- Demo data is disposable and must not be confused with merchant records.
- Never emit environment variables, full customer/order details or secrets in logs or handoff docs.
- Test payment flows with the Stripe test environment and isolated fixtures. Verify webhooks with signatures.

## Suggested starting steps for the next agent

1. Read this file, `README.md`, package scripts, the PRD and the current git status.
2. Confirm the local branch and latest commit before editing.
3. Pick the next narrow deliverable from the remaining PRD milestones (white-label branding, custom domains, production monitoring).
4. Inspect the existing authorization, tenant data model and test conventions before changing the API.
5. Add focused coverage for the user requested behavior, run relevant project checks, update this handoff with verified results, commit and push if that matches the user's continuing instruction.
