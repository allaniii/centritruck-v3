# CentriTruck — Complete Supabase Source

CentriTruck is a fleet-management application with separate Administrator and Driver portals. This is a fresh application: **HTML, CSS and vanilla JavaScript with Vite**, backed by Supabase PostgreSQL, Auth, Storage, Realtime and Edge Functions. It does not use PHP, MySQL, React, XAMPP or a separately hosted Node backend.

Start with this README. It contains the full required setup sequence; the documents in `docs/` add explanations and test coverage.

For day-to-day operation, see the [complete Administrator and Driver interface guide](docs/USER_GUIDE.md).

## 1. What is included

- Administrator: dashboard, trucks, driver accounts, assignments, dispatch scheduling/history, coding rules, maintenance schedules/reports, attendance, reports/CSV/print, company and account settings.
- Driver: dashboard, attendance, assigned truck, delivery confirmation/history, maintenance reports with private images.
- Database-enforced permissions, active-account checks, atomic operations, retry IDs, history-preserving archive/restore and safe deletion checks.
- Nineteen separate HTML pages, responsive CSS, accessible native dialogs, compact top navigation, reduced-motion support and paginated records.
- Authenticated realtime updates with a 30-second reconciliation fallback while visible.
- Paginated notifications with unread filtering, contextual decisions, exact-record links, Manila timestamps and full-inbox unread counts.
- Needs Attention, audited attendance correction, driver trip/request history, explicit maintenance-cancellation vehicle assessment, recoverable report drafts, and document-readiness checks.
- Leaflet/OpenStreetMap map display and an authenticated OpenRouteService proxy for location search and route estimates.
- All 25 supplied screenshot references, versioned SQL, Edge Function source, configuration templates, locked dependencies and tests.

**Configuration is required.** There is no built-in username/password, mock-data fallback or preconnected production database. No external database or hosting project was created or modified while preparing this ZIP. Build and local PostgreSQL test results are in `docs/TESTING.md`; hosted deployment, actual browser rendering and real-device acceptance remain to be performed after setup.

### Languages and tools

| Item              | Purpose                                                         |
| ----------------- | --------------------------------------------------------------- |
| HTML              | Editable content, headings, forms and page structure            |
| CSS               | Layout, theme, responsive behavior and transitions              |
| JavaScript        | Frontend interactions, charts, maps and backend calls           |
| SQL / PL/pgSQL    | PostgreSQL schema, security, rules, transactions and aggregates |
| TypeScript        | Server-side Supabase Edge Functions                             |
| JSON / TOML       | Configuration formats                                           |
| Vite / Node / npm | Development and static-build tooling                            |
| Supabase          | Hosted backend services; its database is PostgreSQL             |

### Folder map

```text
centritruck/
  index.html, login.html, reset-password.html, 404.html
  admin/                 Separate administrator HTML pages
  driver/                Separate driver HTML pages
  src/styles/            Shared theme, layout, components, page styles
  src/js/auth/           Sign-in, recovery and session guards
  src/js/components/     Header/navigation, table, dialog helpers, charts and maps
  src/js/services/       Database, realtime, uploads and driver data
  src/js/pages/          One JavaScript module per HTML page
  src/js/utils/          Dates, CSV safety and formatting
  public/                Images and icons copied to the build
  supabase/migrations/   Versioned new-database installation
  supabase/functions/    manage-driver and route-proxy
  scripts/               First-admin bootstrap and source/security checks
  tests/                 Unit/DOM, PostgreSQL and optional hosted tests
  docs/                  Editing, database, deployment and test guides
  docs/reference/        Your 25 reference screenshots (not published)
```

## 2. Prerequisites and opening the project

Install Node.js 24 LTS and VS Code. The build was tested with Node **24.19.0**, npm **11.9.0**, Vite **8.3.4**, Supabase JS **2.118.0** and Supabase CLI **2.121.0**. Dependencies are pinned in `package.json` and `package-lock.json`. Use modern desktop/mobile browsers; old browsers without native dialog support are outside the target.

1. Extract the ZIP. Open the inner `centritruck` folder, the one containing `package.json`, in VS Code (**File → Open Folder**).
2. Open **Terminal → New Terminal**, and choose PowerShell.
3. Check that you are in that folder:

```powershell
Get-Location
Get-ChildItem
node --version
npm.cmd --version
npm.cmd ci
```

`npm.cmd` and `npx.cmd` work around PowerShell blocking `npm.ps1`. You do not need to change the machine-wide execution policy. Do not type `sh` before these commands. Do not upload `node_modules` to GitHub.

Hosted development needs internet access, a Supabase account and a new Supabase project. The ordinary frontend development path does **not** require Docker. Optional local Supabase and CLI database backup/restore have extra container/PostgreSQL-tool prerequisites.

## 3. Create a new Supabase development project

1. Go to https://supabase.com/dashboard and create a **new, empty** project in the organization you intend to use. Name it, choose a suitable region, and save its database password securely. Do not use an unrelated existing database.
2. Wait for the project to become ready.
3. In the project's **Connect** dialog / API settings, copy the **Project URL** and the **publishable key** beginning `sb_publishable_`.
4. Keep the **project reference** available. This is the project identifier in its dashboard URL, distinct from an API key.

The URL and publishable key are intended for browser use. The database password, secret key (`sb_secret_...`), service-role key, personal access token and ORS key are **server-only secrets**. Never put these in any `VITE_` variable or commit them to Git, even in a private repository.

## 4. Configure the frontend

In the project-root terminal:

```powershell
Copy-Item .env.example .env.local
code .env.local
```

Edit the file:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
VITE_APP_BASE=/
```

Replace the first two placeholders with this project's actual values. Keep `/` for normal Netlify hosting. The file must be named `.env.local`, **not** `.env.local.txt`. Enable file extensions in Windows Explorer if needed.

`VITE_` values are embedded into browser assets at build time. Restart development after changing them; rebuild/redeploy production. `.env.local` is ignored by Git. `.env.example` contains placeholders and belongs in the repository.

For a host that deliberately mounts this app under `/centritruck/`, set `VITE_APP_BASE=/centritruck/`, rebuild, mount the output at that path, and include that path in Auth redirect URLs. Both leading and trailing slashes are required. Page-relative links and Vite's generated asset base are retained.

## 5. Install the new database — primary CLI path

Run these commands **from the project root**. Commands and flags were checked against CLI 2.121.0. They will ask you to authenticate; never paste access tokens into a public chat or source file.

```powershell
npx.cmd supabase@2.121.0 --version
npx.cmd supabase@2.121.0 login
npx.cmd supabase@2.121.0 link --project-ref YOUR_PROJECT_REF
npx.cmd supabase@2.121.0 db push --linked --dry-run
npx.cmd supabase@2.121.0 db push --linked
npx.cmd supabase@2.121.0 migration list --linked
```

Replace `YOUR_PROJECT_REF` with the new project's identifier. Enter the database password in the CLI prompt if requested. Review the dry run before applying.

Apply every versioned SQL file in `supabase/migrations/` in filename order. The initial migration is:

```text
supabase/migrations/20261020110957_centritruck_initial.sql
```

It creates tables, constraints, indexes, the Auth-account trigger, RLS/grants, private protected functions, public RPCs, security-invoker views, aggregate functions, a private `maintenance-images` bucket, its policies, and the `supabase_realtime` publication entries. It runs inside a transaction. `seed.sql` is intentionally empty: it creates no real people, known passwords or assumed Philippine coding laws.

Do not run the same SQL again in the SQL Editor after `db push`. Do not reset an existing company database. The initial migration is for a fresh project; future changes require **new** migrations.

In the Dashboard SQL Editor, run `scripts/security-audit.sql`. Check that all application tables have RLS, all views are security-invoker views, the bucket is private, and the two denial-check queries return zero rows. Also review Supabase's Security/Performance Advisors. Do not resolve permissions problems by disabling RLS or exposing `private` in Data API schemas. The exposed application schema is `public`; `private` must remain unexposed.

**Alternative only:** an experienced operator may execute all delivered migrations once, in order, through the SQL Editor instead of `db push`, but must reconcile CLI migration history before later CLI upgrades. Applying only the initial SQL does not install the current workflows. The supported beginner path above avoids that extra work.

## 6. Configure Auth and recovery email

In Supabase Authentication settings:

1. Enable the Email/password provider.
2. Disable public user signups and anonymous sign-ins. Accounts are provisioned by the administrator.
3. Set a password policy of at least 12 characters. Configure appropriate Auth rate limits.
4. For development, set Site URL to `http://localhost:5173` and allow these exact recovery redirect URLs:

```text
http://localhost:5173/reset-password.html
http://127.0.0.1:5173/reset-password.html
```

If Vite uses a different port, add the exact origin/redirect you actually use. For `npm run preview`, the usual port is 4173; allow its exact recovery URL only if you are testing recovery there.

5. Set up a trusted SMTP sender in Supabase before company deployment, verify the sender domain, and test password-recovery delivery. Default development email delivery has restrictions and rate limits; it is not a company email-service guarantee.
6. Password recovery uses PKCE. Request the email and open its link in the **same browser**; otherwise request a fresh link in the desired browser.

`supabase/config.toml` records local-development settings, but changing it does **not** automatically change your hosted project's Auth configuration. Make the hosted changes above explicitly.

## 7. Securely create the first administrator

Apply the database migration **before** creating this account so the Auth trigger can create its profile.

1. In **Authentication → Users → Add user**, create your own administrator email with a strong unique password. Confirm the email through the Dashboard option where appropriate for your controlled account.
2. Open `scripts/bootstrap-admin.sql`. Replace `REPLACE_WITH_YOUR_ADMIN_EMAIL` with that exact email.
3. Run the script in the new project's SQL Editor as the project owner. It promotes only that known account and refuses to run once any administrator exists.
4. Check:

```sql
select email, full_name, role, active from public.profiles where role = 'admin';
```

There is no public signup form or browser-accessible admin-promotion function. An ordinary Auth account starts as a driver regardless of editable metadata. Keep database-owner access restricted. Do not give drivers SQL Editor access.

## 8. Configure and deploy the Edge Functions

The required functions are `manage-driver` and `route-proxy`. The first creates driver accounts and deletes eligible archived drivers; the second handles geocoding and routes. Both validate a real **user access JWT** with `auth.getUser`, check the current active profile, and return errors on unauthorized requests. `manage-driver` additionally checks the server-controlled admin role.

Archived drivers have a **Delete** action in Registered Drivers, including the directory in Settings. It permanently removes the driver account and login after confirmation. Drivers with assignment, attendance, dispatch or maintenance history must remain archived. To enable deletion on an existing deployment, apply `20261031000000_delete_archived_drivers.sql` with `db push`, then redeploy `manage-driver` and the frontend. Auth deletion and application cleanup run in one transaction, with a second eligibility check during deletion.

Prepare server-only secrets:

```powershell
Copy-Item supabase/functions/.env.example supabase/functions/.env.local
code supabase/functions/.env.local
```

Set:

```dotenv
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,https://YOUR_SITE.netlify.app
ORS_API_KEY=YOUR_OPENROUTESERVICE_KEY
```

`ALLOWED_ORIGINS` contains exact browser origins, comma separated, with no path or trailing slash. Update it for your real Netlify domain/custom domain. If using port 4173, add that origin for preview tests.

In **Edge Functions → Secrets**, confirm `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS` are supplied by the platform. The code reads their `default` entries. If those maps are unavailable in your project, also set these explicit fallback secrets in the server-only file:

```dotenv
APP_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
APP_SECRET_KEY=YOUR_SERVER_SECRET_KEY
```

Remove unused placeholder lines from the file. Do not use a publishable key as the secret key. Obtain an ORS credential through https://openrouteservice.org/dev/ and verify your plan supports geocoding and `driving-hgv` routes. If ORS is not configured, omit that variable: fleet operations still work, and location/route requests clearly report that routing is unavailable. Coordinates can be entered manually in the dispatch form.

Upload secrets and deploy:

```powershell
npx.cmd supabase@2.121.0 secrets set --env-file supabase/functions/.env.local --project-ref YOUR_PROJECT_REF
npx.cmd supabase@2.121.0 functions deploy manage-driver --project-ref YOUR_PROJECT_REF --use-api
npx.cmd supabase@2.121.0 functions deploy route-proxy --project-ref YOUR_PROJECT_REF --use-api
```

`--use-api` uses server-side bundling so this hosted deployment step does not require local Docker. `verify_jwt=false` is intentional in the function configuration because authorization is implemented inside each handler and supports current signing keys. It does **not** mean anonymous access is allowed. Do not remove the `authenticate()` checks or change CORS to `*` to hide failures.

The Auth trigger creates the profile, driver row and notification preferences in the Auth transaction. A failed trigger aborts account creation. A provision request UUID reconciles retries without resetting an existing account's password.

After sign-in, use **Drivers → Create Driver Account**. Successful creation proves the authenticated route is reachable; check the created Auth user and driver record. A driver calling this function must get access denied. `tests/live-security.mjs` includes that negative check. Diagnose failures in Edge logs without logging tokens or passwords.

## 9. Run, test and build

```powershell
npm.cmd run dev
```

Open the exact local address printed by Vite, normally `http://127.0.0.1:5173`. Enter `/login.html` if needed. Do not double-click an HTML file or open it with a `file://` URL. Press **Ctrl+C** in the terminal to stop the server.

For validation and a production build:

```powershell
npm.cmd test
npm.cmd run test:database
npm.cmd run build
npm.cmd run check
npm.cmd run test:restore
npm.cmd run verify
npm.cmd run preview
```

`dist/` is the generated static website; it is created by the build, not included as stale output in this source ZIP. `preview` usually prints port 4173. It uses the existing build, so rebuild after source/environment changes.

The database tests use isolated in-memory PostgreSQL (PGlite) with Auth/Storage schema fixtures. They do not contact your Supabase project. The optional `npm.cmd run test:live` requires the separate test credentials described in `docs/TESTING.md`; it creates attendance test records and must not target production.

`npm run verify` is the release gate used by GitHub Actions and Netlify: source checks, unit/DOM tests, database integration tests, a synthetic local restore exercise, and the production build. The local restore test does not certify hosted Auth/SMTP or Storage recovery. See [the change audit](docs/CHANGE_AUDIT_2026-11-14.md) and [follow-up review](docs/FOLLOWUP_REVIEW_2026-11-14.md) for the current verification scope.

## 10. First working end-to-end flow

1. Sign in as the administrator you bootstrapped.
2. In **Settings → Company**, enter company contact information and the maintenance threshold.
3. In **Settings → Coding Schedule**, create an area. Choose either verified active coding rules or an explicit no-restriction policy for an appropriate test area. Save at least one active rule when policy is `rules`. Then choose the default area in Company settings. A missing policy correctly blocks dispatches.
4. Create a driver account through Settings. Deliver its initial credentials privately; do not commit passwords. The driver can use recovery to choose a new password.
5. Add a truck, then use its **Assign** action to assign the driver. Trucks and drivers cannot be reassigned while they have active dispatches.
6. Create a dispatch using that driver/truck, a configured area, departure and planned end. Times are interpreted in Asia/Manila, even if a developer's computer uses another timezone. Select actual location search results for the map, or enter coordinates. Start with a departure at or just before the current Manila time to test departure; end must be in the future.
7. In a different browser/private window, sign in as the driver. Time in, then time out. Time stamps come from PostgreSQL, not the browser.
8. On Delivery Status, select **On the Way** and confirm. **Not Yet Delivered** keeps the dispatch active. **Delivered** is permitted only after departure and closes it. Terminal trips cannot be reopened through the normal driver action.
9. Submit a maintenance report with a required JPG/PNG/WebP photo up to 5 MB. Confirm it appears as Needs review, then have an administrator assess and confirm its priority.
10. Review/schedule the report. Scheduling maintenance that conflicts with an active dispatch is rejected; resolve the dispatch explicitly first. Complete the service and verify its linked report is resolved.
11. Check Attendance, Reports, CSV export and Print / Save as PDF. Confirm updates in both sessions and after disconnect/reconnect.
12. Test Archived trucks and restoration. A referenced archived truck cannot be permanently deleted; its historical links are retained.

## 11. Deploy the frontend to Netlify

1. Commit this source to a repository controlled by you/the company. Confirm secrets and `node_modules` are ignored.
2. In Netlify, import the repository. If `package.json` is at repository root, leave base directory blank; if the repository contains an outer folder, set base directory to `centritruck`.
3. Set build command **`npm run build`**, publish directory **`dist`**, Node **24**, and the three `VITE_` variables from your production project.
4. Use a **separate production Supabase project** and repeat database/Auth/admin/Edge setup there. A Netlify deploy does not deploy SQL or Supabase functions.
5. Deploy, use the resulting HTTPS URL, then set the production Supabase Site URL to that origin and allow `https://YOUR_SITE.netlify.app/reset-password.html`. Add any real custom-domain recovery URL too.
6. Update `ALLOWED_ORIGINS` and deploy server secrets for the production origin. Test recovery with production SMTP.
7. Open and reload every HTML path directly, especially `/admin/dashboard.html`, `/admin/dispatch.html`, `/driver/dashboard.html` and `/driver/maintenance.html`. Test wrong-role navigation and signed-out access. There is no SPA catch-all rewrite; `/404.html` handles genuine missing pages.
8. Run the workflow above with controlled production smoke-test records and both roles. Check Supabase Advisors, Auth logs, function errors, Storage permissions and realtime subscriptions.

Use Netlify deployment history to restore an earlier compatible frontend build if needed. Database changes need a separately planned forward fix or tested backup restore; rolling back a frontend does not undo SQL changes. See `docs/DEPLOYMENT.md`.

## 12. Troubleshooting

| Symptom                                           | Check                                                                                                                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.ps1 cannot be loaded`                        | Use `npm.cmd` / `npx.cmd`; no system-wide policy change needed                                                                                      |
| `sh is not recognized`                            | Run the PowerShell commands without `sh`                                                                                                            |
| Missing setup configuration                       | `.env.local` is beside `package.json`, has the exact variable names and a modern publishable key; restart/rebuild                                   |
| Auth login succeeds but portal does not open      | Migration/profile exists; `profiles.active` is true; first admin was promoted server-side                                                           |
| Recovery redirects incorrectly                    | Exact origin, port and `/reset-password.html` are allowlisted; request/open in the same browser                                                     |
| No recovery email                                 | SMTP setup, sender verification, spam folder, Auth delivery rate limits                                                                             |
| `relation/function does not exist`                | Apply the delivered migration to the same project configured in `.env.local`                                                                        |
| RLS / permission error                            | Correct role, active account, assignment and ownership; run the audit SQL and tests; never disable RLS                                              |
| Edge 401 / failed request                         | Function deployed to the same project; signed-in user JWT present; handler authentication intact; modern key maps/fallback secrets configured       |
| CORS error                                        | Exact frontend origin in `ALLOWED_ORIGINS`; no URL paths/trailing slashes; confirm function deployment                                              |
| Driver creation fails                             | Name/email/password validation, duplicate email, Auth trigger logs, server secret key; retry unchanged input to reconcile an uncertain response     |
| No realtime updates                               | Correct publication entries, authenticated SELECT policy, websocket connectivity; watch reconnecting/stale state; polling runs only in visible tabs |
| Dispatch blocked by coding                        | Configure the chosen area, rules or explicit no-restriction policy; check last numeric plate digit and entire planned Manila interval               |
| Dispatch blocked unexpectedly                     | Overdue unfinished dispatch/service, inactive driver, expired license or an overlapping reservation                                                 |
| Cannot delete archived truck                      | Referenced history is protected; retain the archive                                                                                                 |
| Route not available                               | ORS secret, provider quotas, valid Philippines coordinates, internet/tile access; no invented distance/time fallback                                |
| Changed env but production still uses old project | Rebuild and redeploy; `VITE_` values are compiled into assets                                                                                       |

## 13. Working with a classmate and editing

Both developers must use the **same development Project URL and publishable key** to share accounts and records. GitHub shares source files; it does not copy a database, Auth accounts, Storage objects or server secrets. Share development access securely and give each developer an appropriate Supabase organization role.

Do not put company production data in your test project. Keep separate production environment values and access rights. Run new migrations once against the shared database, then commit them so other developers have the same schema history.

Edit ordinary page content in `admin/*.html` or `driver/*.html`. Colors are in `src/styles/tokens.css`; shared layout is in `src/styles/layout.css`; page logic is in the matching `src/js/pages/<role>/<page>.js`. `docs/EDITING_GUIDE.md` maps every page and explains service and backend rule changes.

## 14. Backups, limits, updates and company handover

Free/entry plans are not unlimited or an uptime guarantee. Before selecting a company production plan, check current [Netlify pricing/credit rules](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [Netlify terms](https://www.netlify.com/legal/terms-of-use/), [Supabase pricing](https://supabase.com/pricing), and your ORS/tile-provider terms. Check commercial use, project pausing, database/storage size, monthly active users, function invocations, egress, realtime limits, build credits, email quotas and backup availability. This source is configured for Netlify; it does not assume Vercel Hobby is suitable for company use.

For CLI database backups, install and start Docker Desktop (separate from the normal hosted-development prerequisites), link the correct project and store backups **outside the source repository**:

```powershell
New-Item -ItemType Directory -Force ..\centritruck-backups
npx.cmd supabase@2.121.0 db dump --linked --role-only --file ..\centritruck-backups\roles.sql
npx.cmd supabase@2.121.0 db dump --linked --file ..\centritruck-backups\schema.sql
npx.cmd supabase@2.121.0 db dump --linked --data-only --use-copy --file ..\centritruck-backups\data.sql
```

Protect these exports as private company data. Database exports do not include Storage file bytes: separately copy private maintenance images using authenticated Storage download/S3 tooling or the Dashboard, preserving object paths. Save migration history, function source and an inventory of Auth/SMTP/origin settings; keep credentials in the company's secret store.

**Restore drill:** create an isolated empty recovery project, install PostgreSQL client tools, follow Supabase's [current restore procedure](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) for `roles.sql`, `schema.sql` and `data.sql`, and disable triggers only within the restore session as prescribed (`session_replication_role=replica`). This prevents this app's Auth trigger from duplicating profile rows during a data restore. Do not apply the initial migration and then restore the same schema on top of it. Restore custom Auth triggers/Storage policies from the retained migration as needed, migration history, Storage bytes, hosted Auth settings and function secrets. Run audit/test/smoke checks before switching the frontend. Never restore over a live project as a first test. The synthetic local restore exercise now runs through npm run test:restore. A hosted recovery-project restore, actual Storage transfer and SMTP recovery remain unverified.

Linked maintenance images are retained with their reports and cannot be removed through ordinary user Storage deletion. Interrupted uploads may leave unlinked objects. Use the authenticated cleanup script documented in `docs/DATABASE.md` to review objects older than seven days; never bulk-delete a bucket. Keep the company's actual retention policy separate from operational archive behavior.

For future schema changes, create a new migration with `npx.cmd supabase@2.121.0 migration new descriptive_name`, test it against development data, back up production, review `db push --dry-run`, then apply it. Do not edit an already-applied migration or delete history to bypass an error. Do not run `db reset` against production.

Handover should include company-owned GitHub, Netlify, Supabase, domain, SMTP and ORS accounts; at least two authorized administrators; MFA on provider accounts; tested backups; documented restoration/rollback; usage alerts and an owner for ongoing updates. Reassess the deliberate single-fleet transaction lock and bounded selectors before expanding to large fleets or multi-company tenancy.
