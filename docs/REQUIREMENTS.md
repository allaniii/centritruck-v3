# CentriTruck — Supabase Backend Master Prompt

This is the original project brief, retained for provenance. Later approved workflow/layout revisions are described in USER_GUIDE.md and CHANGE_AUDIT_2026-11-14.md. In particular, current navigation uses the approved compact top bar; historical sidebar/drawer instructions below describe the earlier reference.

## 1. Task, scope, and technology decision

Build CentriTruck from scratch, a complete fleet management web application for a trucking company, with Administrator and Driver portals. Deliver the complete working source ZIP, Supabase migrations and functions, configuration templates, tests, and beginner-friendly setup/deployment/editing guides. Do not deliver only a dashboard mockup, snippets, or nonfunctional buttons.

Use the attached CentriTruck screenshots as the PRIMARY visual and functional reference. Match their layout, hierarchy, spacing, typography, sidebar, cards, tables, tabs, badges, forms, modals, icons, and interactions as closely as practical. Preserve CentriTruck’s identity. PickleTrack is the reference for interaction polish and readable organization, not a reason to copy its business modules or replace the CentriTruck design.

The chosen architecture is a multi-page HTML/CSS/vanilla JavaScript frontend with Supabase as the backend. Use Vite as the development/build tool and configure every HTML page as a build entry. No React, Vue, Laravel, PHP backend, MySQL runtime, or XAMPP requirement. Do not implement a single-page application or require a framework to edit ordinary page content.

### Languages used

| Language | Purpose |
| --- | --- |
| HTML | Editable page structure, forms, tables, and semantic content. |
| CSS | Theme, responsive layout, components, and transitions. |
| JavaScript | Frontend interactions, Supabase client calls, charts, maps, and realtime subscriptions. |
| SQL / PostgreSQL procedural SQL where needed | Tables, constraints, indexes, RLS policies, transactions, functions, triggers, and aggregates. |
| TypeScript | Supabase Edge Functions for privileged account operations and protected external-service integration. Keep the frontend vanilla JavaScript. |

Supabase is a backend platform, PostgreSQL is its database engine, and Vite is a build tool; they are not additional programming languages. JSON/TOML are configuration formats. Node.js/npm are development/build prerequisites, not a separately hosted Node backend.

### Supabase responsibilities

- PostgreSQL: persistent operational records and relational constraints.
- Auth: login, sessions, password recovery, and identity.
- Row Level Security (RLS): administrator/driver record access.
- Storage: private maintenance images and other authorized uploads.
- Realtime: update admin/driver views after database changes.
- Database RPC functions: atomic dispatch, delivery, attendance, assignment, and maintenance workflows.
- Edge Functions: admin-only user provisioning and external map/routing calls that require secrets.

Supabase supplies infrastructure; implement CentriTruck’s business rules explicitly. Verify current official Supabase documentation and compatible dependency versions before writing implementation-specific configuration.

## 2. Fresh build and reference inspection

This is a NEW Supabase application, not a migration from PHP/MySQL. Start with a clean project and a new Supabase schema. Do not require an old source ZIP, legacy database export, account conversion, or migration from another system. Do not create PHP/MySQL compatibility code or a legacy MIGRATION.md guide.

Inspect the supplied screenshots, brand assets, and written requirements before implementation. Use them to build the required pages and workflows directly in the chosen stack. If existing code is supplied as an optional reference, use it only to understand desired behavior or reusable assets; it does not change the fresh-build scope.

Create new Auth accounts and operational records through the documented setup and application flows. Optional demo data must be clearly labeled and kept separate from real company data. Do not overwrite any existing external project or unrelated files.

Supabase SQL migration files are still required: in this prompt, these mean version-controlled scripts that create and evolve the NEW PostgreSQL schema, not conversion from PHP/MySQL.

Two developers pointing to the same development Supabase project share its accounts and records. GitHub synchronizes source code, not database contents. Keep development/test data separate from the company’s production project.

## 3. Screenshot fidelity and interaction polish

Inspect every supplied image and create docs/SCREENSHOT_MAP.md mapping source filenames to role, page, tab, modal, and implemented path. Duplicate basenames such as Dashboard2.png or Maintenance1.png must be distinguished by image content and original path. Never assume duplicate names mean redundant assets.

Reference set includes Attendance; Dashboard1/2; Dispatch1/2/3; Maintenance1/2/3/4; Reports1/2; Settings1/2/3; Trucks/Trucks2; driver Dashboard2; Delivery Status; Driver_Attendance; Driver_Dashboard1; driver Maintenance1/2; My Truck; and Login.

If an image cannot be opened, record the gap and continue with available references and written requirements. Do not claim exact visual matching for unseen screenshots.

### Required visual direction

- Fixed near-black desktop sidebar, approximately 260px at the reference desktop width; gold text/icons on a dark gold-tinted active item.
- White header with breadcrumb at left and notifications/user avatar/role at right.
- Very light gray page background, white rounded cards, subtle gray borders/shadows, generous consistent spacing, black headings, muted supporting labels.
- Gold highlights and chart line; black primary action buttons where shown in the screenshots. Do not turn every button gold.
- Consistent green success, amber warning, and red urgent badges with readable text.
- Admin dashboard: three KPI cards; narrower Truck Information next to wider Weekly Operations Activity; Recent Dispatch and Maintenance Alert below; full-width monitoring sections further down.
- Driver dashboard: stacked information, coding, current delivery, and attendance cards; broad action buttons and the reference field grid.
- Login: large truck-photo panel on the left with dark overlay and bottom-aligned text; light right panel with centered white sign-in card, black button, and gold-accent explanatory note. Collapse appropriately on mobile.
- Match the reference typeface when identifiable and licensed; otherwise use a close documented fallback. Use supplied brand assets when available. Do not use a whole screenshot as the page background or flatten functional UI into images.
- Screenshot names, dates, counts, plate numbers, people, and company contact information are reference content; use configured company details and live records in production. Demo fixtures must be clearly separate.

### Transitions inspired by PickleTrack

Use subtle fade/rise page entrances (200–350ms), small initial card staggering (40–60ms), button/nav/focus transitions (120–200ms), and modal/drawer fades/translations (180–250ms). Animate opacity and transform where possible. Add clear pressed, selected, loading, success, error, and disabled states. Do not animate all properties or replay card entrances on realtime refresh. Avoid endless pulsing, large bounce effects, layout-shifting hover movement, and artificial loading delays.

Honor prefers-reduced-motion. Content must remain visible without animations. Disable duplicate submissions while pending, but do not show success before a server commit. Preserve entered form data on recoverable errors.

Responsiveness requires layout work: mobile sidebar drawer, stacked cards, scrollable table containers, fluid charts/maps, and usable phone modals. Test around 360, 768, 1024, and 1440px plus reference screenshot dimensions. Prevent whole-page horizontal overflow. Provide visible keyboard focus, labels, touch-friendly controls, adequate contrast, accessible live messages, modal focus trapping/return, and Escape handling. Never make hover the only way to discover controls.

### Mandatory mobile acceptance criteria

Mobile responsiveness is required for EVERY Administrator and Driver screen, including all tabs, dialogs, filters, and error/empty states. Preserve the screenshot layout on desktop and adapt its hierarchy for phones; do not shrink the desktop canvas or hide essential actions.

- Include the viewport meta tag. Support widths down to 320px, portrait and landscape, with no page-wide horizontal scrolling.
- Use a hamburger-triggered sidebar drawer with backdrop, accessible expanded state, close button, Escape support, focus management, and body scroll locking while open. Close it after navigation.
- Stack multi-column cards and forms into one column on narrow screens. Let headings, toolbars, search fields, and filters wrap cleanly.
- Keep essential table fields/actions accessible. Use labeled scrollable table containers or purposeful mobile record cards; never silently drop data or actions.
- Make primary driver actions such as Time In, Time Out, Confirm Status Update, and Submit Maintenance Report easy to reach and tap. Target at least 44 by 44 CSS pixels for interactive touch areas.
- Use readable text and approximately 16px input text on phones. Support browser zoom; never disable user scaling.
- Keep dialogs within the visible viewport with independently scrollable content. Handle the on-screen keyboard and safe-area insets; fixed actions must not cover inputs or messages.
- Resize charts and maps to their containers. Provide usable legends, labels, and touch controls; ensure a map does not trap normal page scrolling.
- Adapt login to a single-column form-first layout on small screens, reducing or hiding decorative imagery while keeping branding and all login controls.
- Make maintenance image selection/upload work on mobile, with preview, progress, validation, and retry feedback.
- Keep animation lightweight and respect reduced motion. Responsive layout and usable controls are mandatory even when animation is disabled.
- Test login, dispatch creation, filters, delivery confirmation, attendance, and maintenance reporting at 320, 360, 390, 768, 1024, and 1440px. Include mobile Safari/Chrome checks where available, and document emulator-only or untested coverage honestly.

## 4. Orderly, editable multi-page structure

Use the following baseline, adding files only when needed. Keep page-specific content in its own HTML file; shared JS may mount the header/sidebar and reusable widgets. Do not generate every screen from one enormous app.js or duplicate shared layout markup across all pages.

```text
centritruck/
  index.html
  login.html
  reset-password.html
  404.html
  admin/
    dashboard.html
    trucks.html
    drivers.html
    dispatch.html
    maintenance.html
    attendance.html
    reports.html
    settings.html
  driver/
    dashboard.html
    attendance.html
    my-truck.html
    delivery-status.html
    maintenance.html
  src/
    styles/
      tokens.css
      base.css
      layout.css
      components.css
      animations.css
      pages/
    js/
      app.js
      config.js
      lib/supabase-client.js
      auth/
      components/
      services/
      pages/admin/
      pages/driver/
      utils/
  public/
    images/
    icons/
  supabase/
    config.toml
    migrations/
    seed.sql
    functions/
      _shared/
      manage-driver/
      route-proxy/
  scripts/
  tests/
  docs/
    DEPLOYMENT.md
    EDITING_GUIDE.md
    DATABASE.md
    SCREENSHOT_MAP.md
    TESTING.md
    CLEANUP.md
  .env.example
  .gitignore
  package.json
  package-lock.json
  vite.config.js
  netlify.toml
  README.md
```

Create components for AppSidebar, AppHeader, Breadcrumb, PageHeader, StatCard, StatusBadge, DataTable, SearchInput, FilterSelect, Modal, FormField, EmptyState, RouteMap, DeliveryTimeline, NotificationBell, and Toast as useful. Do not add a separate file for every trivial line of markup.

Use descriptive names and readable unminified source. Keep event handlers, Supabase calls, and formatting separate. Use ES modules, consistent indentation, short focused functions, and comments that explain business decisions. Centralize statuses, theme tokens, dates, configuration, and error translation. Use safe DOM text insertion for user data; avoid unsafe innerHTML interpolation.

Clean up confirmed unused imports, dead endpoints, duplicate styles/scripts, obsolete backups, stale build artifacts, and unused dependencies. Search references before deletion. Preserve migrations, licenses, needed assets, documentation, and real user data. Document removed/consolidated files and replacements in CLEANUP.md. Exclude node_modules, secrets, production exports, temporary files, and redundant ZIPs from delivery. Keep lockfiles and reproducible install/build instructions.

## 5. Database, authorization, and reliable transactions

Define profiles linked to auth.users, drivers, trucks, driver_truck_assignments, dispatches, delivery_status_logs, attendance, maintenance_reports, maintenance_schedules, coding_rules, notifications, company_settings, and supporting audit/settings tables as needed. Provide keys, foreign keys, indexes, timestamps, status constraints, and unique human-readable truck/dispatch identifiers. Generate IDs safely under concurrent inserts; do not use MAX(id)+1.

Store operational instants as timestamptz and evaluate/display company schedules in Asia/Manila. Define local-day boundaries for attendance/reports and handle overnight trips. Derive aggregates from records rather than hardcoded KPI values.

Create reproducible versioned SQL migrations for tables, grants, RLS, functions, indexes, Storage policies, and Realtime setup. Document fresh installation versus upgrading an existing database. Optional seed.sql must contain no real personal data or known production passwords. Never require a nonexistent migration file or silently reset an existing project.

### Security boundaries

- Enable RLS for every exposed application table. Set Data API grants explicitly and grant only required operations.
- Model administrators and drivers in server-controlled role data. Never authorize from editable user_metadata, a submitted role field, hidden buttons, or localStorage flags.
- Drivers may read only their profile, assigned vehicles/deliveries, own attendance/reports, and authorized notices/settings. Limit writable columns/actions: a driver must not change assignment IDs, role, ownership, authoritative timestamps, or another person’s records.
- Define SELECT/INSERT/UPDATE/DELETE policies deliberately, including USING and WITH CHECK where applicable. Test direct API requests rather than only UI navigation.
- Client route guards improve usability; the static HTML shell is public and contains no private embedded records. RLS/RPC/Edge authorization protects the actual data.
- Use the project URL and publishable key in frontend config. They are public client values. Never expose service-role/secret keys, database passwords, or routing secrets in browser bundles or VITE_ variables.
- Treat every RPC as a public API surface. Authenticate and authorize it, restrict EXECUTE, validate inputs, and prevent direct table writes from bypassing protected workflows.
- Prefer invoker privileges. If a restricted SECURITY DEFINER RPC is necessary for atomic protected writes, justify it, set a safe search_path, qualify names, revoke default PUBLIC/anon execution, grant narrowly, and enforce actor/role/ownership checks internally. Keep privileged helper functions in a private schema.
- Use security-invoker views or otherwise restrict privileged views so aggregate/report endpoints do not bypass RLS.
- Check current account active status for protected operations; account deactivation must not depend solely on waiting for stale JWT role claims to expire.

### Authentication and account management

Implement Auth sign-in/out, password recovery/change, role-based redirect, session expiry, and administrator-only driver provisioning. No public administrator/staff registration. Bootstrap the first administrator securely through documented server-side steps, without browser-exposed credentials.

The screenshot says Username. Supabase’s standard password login uses supported Auth identifiers such as email. Preserve layout; either use a clearly labeled Email field and document this intentional adaptation, or implement a secure, rate-limited server-side username login flow. Never publish a username-to-email account directory or fake username support.

The manage-driver Edge Function must verify the caller’s JWT, query server-controlled admin/active status, validate fields, and only then perform privileged Auth operations. A publishable key alone is not administrator authentication. Provisioning Auth plus profile rows is not a single database transaction: handle partial failures with retry-safe reconciliation or compensating cleanup. Use generic auth errors, avoid password/token logs, configure CORS for intended origins, and verify current JWT settings rather than disabling security to fix a 401.

### Atomic business actions

Use one database transaction/RPC for each multi-row operation. Multiple browser requests or multiple separate database calls from an Edge Function are not an atomic transaction. Protect dispatch/assignment and attendance against concurrent requests using suitable constraints and row locks. Validate mutations at the database boundary and restrict bypass paths.

Use idempotency keys where retries could duplicate operations. Maintain server timestamps and actor/audit records. Do not trust the browser clock for attendance or history.

Archive referenced trucks and accounts; preserve operational history and assignment links. Provide archived views and restoration when valid. Permanent deletion requires dependency checks and a clear explanation if blocked. Do not cascade-delete deliveries or maintenance merely to avoid a foreign-key error.

Private Storage buckets must enforce ownership/admin access for uploads and downloads. Use bounded image sizes, allowlisted MIME types, safe object paths, and signed URLs where appropriate. Handle failed uploads/orphan objects and retention. Never make all images public to bypass an access error.

## 6. Administrator portal

### Dashboard

Implement database-derived Total Trucks, Active Dispatch, and Maintenance Alert KPIs; Truck Information; Weekly Operations Activity line chart; Recent Dispatch; Maintenance Alert card; Driver Attendance Monitoring; Delivery Monitoring; and Driver Maintenance Queue. Define what each metric counts, including its date range and archived/cancelled-record handling. Provide loading, error, empty, and populated states.

Use authenticated Supabase Realtime subscriptions for relevant attendance, delivery, dispatch, maintenance, and notification changes. Configure publications and authorization explicitly. Subscribe, fetch initial authorized state, and reconcile on reconnect to avoid missed updates. Refetch affected aggregates after events, debounce bursts, and unsubscribe on page exit/sign-out. Show live/reconnecting/stale states truthfully. A bounded polling fallback is acceptable during disconnects; pause it in hidden tabs and avoid overlapping requests. Do not expose data via public broadcast channels.

### Trucks and drivers

Support truck listing, add, view, edit, archive/delete, search, maintenance filters, driver management, and driver assignment. Truck columns: Truck ID, Plate Number, Truck Type, Assigned Driver, Maintenance Status, Coding Today, Next Maintenance, Actions.

Truck statuses: Available, On Delivery, Under Maintenance, Out of Service. Maintenance labels: Up to date, Due Soon, Overdue. Coding labels: Allowed, Coding Restriction. Derive availability consistently from operational state and assignments rather than allowing arbitrary contradictory edits.

Store make, model, truck identifier, plate, type, status, and relevant maintenance information. Preserve assignment history and prevent conflicting active assignments. Show only eligible active drivers and trucks when creating assignments.

### Dispatch

Top cards: On Route, Available, Coding Restricted Today. Tabs: Dispatch Schedule and Trip History. Columns: Dispatch ID, Date, Driver, Plate Number, Destination, Schedule, Status, Actions.

Provide a Philippine route map with pickup, destination, route, distance, and estimated travel time. The New Dispatch modal includes: Dispatch ID (generate if blank), Date, Coding Area, Driver, Truck, Plate Number, Schedule, Client/Delivery, Pickup Location, Delivery Location, Delivery Status, Notes.

Selecting a truck shows plate, truck ID, type, assigned driver, and eligibility: Available, Coding Restriction, Under Maintenance, Out of Service. Store a start and planned end date/time so overlap detection is well-defined; support overnight trips.

Reject dispatch creation/update when the truck is under maintenance, out of service, coding-restricted during the relevant planned travel interval, or already assigned to an overlapping active dispatch. Also reject unavailable/inactive drivers and overlapping driver assignments. Define terminal versus active statuses and allowed transitions explicitly.

Run friendly client-side checks and authoritative server-side checks. Use transactions and consistent row locking for truck/driver reservation so simultaneous submissions cannot bypass overlap checks. Define interval overlap as existing_start < proposed_end AND existing_end > proposed_start, and handle ongoing overdue trips explicitly. Revalidate rescheduling, truck changes, and driver changes. Do not rely on a check performed before the transaction.

### Configurable number coding

Store CodingRule records with area, weekday, restricted plate digits, start time, end time, and active status. Use area and Asia/Manila local date/time to evaluate the relevant plate digit against active rules. Handle midnight-crossing schedules/rules and interval intersections. Clearly document how multiple matching rules combine.

Do not embed one permanent Philippine policy as universal law. Any seed rules must be clearly illustrative and administrator-editable. Display the evaluated area/date/time and distinguish missing policy configuration from a confirmed unrestricted result. Require a configured applicable policy or an explicit administrator-configured no-restriction policy before accepting dispatches.

Show consistent coding results in Trucks, Dispatch, Driver My Truck, and Driver Delivery Status. Reuse one authoritative server-side eligibility service.

### Maintenance

Tabs: Schedule, Maintenance History, Alerts, Driver Reports. Summary cards: Scheduled Maintenance, Open Repairs, Urgent Reports. Columns: ID, Truck, Service Type, Scheduled Date, Priority, Status, Assigned Mechanic, Actions.

Priorities: Low, Medium, High, Urgent. Schedule statuses: Scheduled, In Progress, Completed, Cancelled. Allow scheduling, updating, completing, and cancelling services; retain history. Define due-soon thresholds through settings. Driver reports must appear in Driver Reports and the dashboard queue promptly after a committed change. Allow review and conversion to maintenance work without losing the original report. Handle conflicting dispatches explicitly; never silently cancel them when scheduling maintenance.

### Attendance

Summary: Total Records, Drivers Tracked, Showing. Filters: Date, Driver, Reset. Columns: Driver Name, Date, Time In, Time Out, Shift Duration, Status. Data comes from driver time-in/out actions. Support overnight shifts and consistent date filtering.

### Reports

Provide fleet activity, dispatch activity, deliveries, maintenance, truck availability, and attendance reporting using screenshot-aligned cards, bar charts, line charts, and tables. Include date-range filters, meaningful empty states, accurate aggregations, authorized CSV exports, and print-friendly reports. Prevent CSV formula injection in exported user-controlled text. Add PDF export only with a documented implementation/dependency; never provide a nonfunctional download button.

### Settings

Provide company information, administrator-managed driver accounts, dispatch configuration, number coding rules, maintenance thresholds, and other settings visible in supplied screenshots. Persist settings and enforce them in backend services. Validate changes and protect administrator-only actions. Notifications must link to authorized relevant records and support read/unread state.

## 7. Driver portal

Navigation: Dashboard, Attendance, My Truck, Delivery Status, Maintenance. Never expose fleet administration controls or other drivers’ private records.

### Dashboard and My Truck

Match the driver screenshots. Show assigned truck, current delivery, attendance state, coding status, and useful maintenance notices from actual records.

My Truck includes Assigned Vehicle (truck name, ID, plate, status), Number Coding Status (ID, plate, today’s status, Allowed to Travel/Coding Restricted, evaluation context), and Vehicle Details (make, model, ID, plate, status). Show a clear unassigned state when appropriate.

### Delivery Status

Show Current Delivery: driver, assigned truck, route, current status, last updated time, and truck coding eligibility. Allow On the Way, Delivered, or Not Yet Delivered with an explicit Confirm Status Update button. Define how these labels map to dispatch lifecycle; Not Yet Delivered must not silently close a trip.

Every accepted update must atomically update the authorized dispatch, append a DeliveryStatusLog with actor/status/timestamp, and make the result available to admin monitoring. Prevent invalid/repeated terminal transitions and duplicate logs from retrying the same submission. Show Route Progress: Departure, In Transit, Destination, derived from actual state rather than a timer.

### Attendance

Allow Time In, Time Out, active shift display, and attendance history. Prevent duplicate active shifts and time-out without an active shift on the server, including simultaneous requests from two tabs. Serialize changes by locking the driver record or another documented robust approach. Use server timestamps and calculate duration automatically. Show active-shift duration without treating the browser clock as authoritative.

### Maintenance reporting

Allow reports for the driver’s assigned truck with automatically resolved truck, issue category, description, priority, optional image, and server timestamp. Validate ownership on submission. Preserve the report’s truck association if assignments later change. Show submission feedback and report history/status; make new reports available in admin views promptly after a committed change.


## 8. Route maps, reports, and external integrations

Use a suitable map renderer, tile source, geocoder, and route provider for Philippine pickup/delivery locations. These are separate integrations. Preserve attribution and document credentials, quotas, and internet requirements. Return real route distance/time from a provider; show unavailable states instead of invented values. Keep secret provider keys in Edge Function secrets. Restrict any public browser key as supported. The route-proxy must validate coordinates, authenticate callers, rate-limit requests, allowlist upstream services, and never fetch arbitrary user-supplied URLs.

A route map is not live GPS. Do not claim vehicle tracking unless device/location collection and permissions are explicitly implemented. Do not add background tracking beyond the requested scope.

Use bounded queries, pagination, indexes, and database aggregates for reports. Do not fetch the entire database to calculate every dashboard card. Exports must apply the same authorization as on-screen views; neutralize spreadsheet formula injection in CSV fields. Provide printable reports and document any PDF library actually used.

## 9. Development configuration and hosting

Target a static Netlify deployment with Supabase hosted separately. Keep the frontend portable to compatible static hosts. Do not promise a free tier is unlimited or guarantees uninterrupted company operations. Verify current commercial-use terms and quotas before choosing a plan; do not assume Vercel Hobby is appropriate for company production use.

Provide .env.example with placeholders:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
VITE_APP_BASE=/
```

Use VITE_APP_BASE consistently in Vite configuration, navigation, and asset/service paths, or clearly document an equivalent supported convention. Validate missing configuration with a helpful setup message. Ignore .env.local and all secret files. Explain that VITE_ values are embedded into the browser build and changing them requires rebuilding. Keep Edge Function secrets separately on Supabase.

Pin dependencies and commit the lockfile. Provide npm scripts for dev, build, preview, and meaningful tests. Configure all root/admin/driver HTML entries for the installed Vite version. Use build output dist/ as the frontend publish directory. Do not publish supabase/, docs/, secret files, or the raw source tree. Do not use a catch-all SPA rewrite that hides missing HTML pages. Verify direct navigation and reload on each page.

README.md must include complete beginner-friendly Windows PowerShell instructions: install the tested Node version, open the project folder in VS Code, copy .env.example to .env.local, fill public client values, run npm.cmd ci and npm.cmd run dev, and open the printed local URL. Explain npm.cmd as an option when npm.ps1 is blocked; do not require changing the machine-wide execution policy. XAMPP/PHP/MySQL are unnecessary for this target architecture.

In the same README.md, document creating a Supabase project, applying migrations, configuring Auth and production redirect URLs, bootstrapping admin, deploying required Edge Functions, setting server secrets, Storage policies, and Realtime setup. Verify installed CLI commands with --help. Local Supabase development is optional and has its own CLI/container prerequisites; do not conflate it with the hosted-development path.

DEPLOYMENT.md must cover Netlify Git deployment, build command, publish directory, build variables, HTTPS, production Auth URLs, email delivery configuration if recovery/invitations use email, function deployment, production smoke tests, backup/export/restore, usage monitoring, and rollback. Do not claim deploying the frontend also deploys the database/functions. Hosting/provider accounts and the repository should be accessible to the company for handover.

### Required README.md setup contents

A beginner must be able to set up the delivered project by following README.md alone. Keep all required steps in one ordered sequence; additional documentation may explain details but must not hold missing essential instructions.

1. Explain the architecture, languages, folder structure, and prerequisites, including the tested Node.js/npm and Supabase CLI versions where required.
2. Explain how to extract the ZIP, open the project root in VS Code, and open a PowerShell terminal in that folder.
3. Explain how to create/select a new Supabase project and locate its URL and publishable key. Clearly distinguish public client values from server-only secrets; use placeholders throughout.
4. Show how to copy .env.example to .env.local and fill every variable actually used by the implementation. Explain that a filename such as .env.local.txt is incorrect.
5. Give the exact verified database installation steps and migration order, including tables, functions, RLS/grants, Storage, and Realtime. Choose one primary setup method and clearly label alternatives; do not tell users to execute the same schema twice.
6. Explain Auth settings, local/production Site URL and redirect allowlists, and email configuration needed for password recovery or invitations.
7. Explain secure first-administrator creation and role assignment, then how that administrator creates driver accounts. Include no universal default password and no public role-escalation shortcut.
8. Give exact Edge Function deployment steps, required secrets, and how to confirm the functions are reachable and authorized. Explain which features require external routing credentials and how to configure them.
9. Include npm.cmd ci, npm.cmd run dev, the expected local address behavior, and how to stop the development server. Include npm.cmd run build and npm.cmd run preview, with expected output locations.
10. Provide a short verification flow: sign in as administrator, create a driver and truck, assign them, create an eligible dispatch, sign in as driver, time in/out, update delivery, submit maintenance, and confirm administrator updates.
11. Include Netlify deployment steps, build command, dist publish directory, environment variables, HTTPS, updated production Auth URLs, and direct-page reload tests. Explain that Supabase backend deployment is separate from frontend deployment.
12. Troubleshoot missing environment values, npm.ps1 restrictions, failed Auth redirects, permission/RLS errors, Edge Function 401/CORS failures, missing migrations, absent realtime updates, and unavailable map keys without suggesting disabling access controls.
13. Explain how classmates share the same development backend, how to keep production separate, and where source changes versus database changes are saved.
14. List free-tier limitations to verify, backup/export and restore instructions, account ownership for company handover, and how to perform future schema updates without deleting existing data.

The final README must contain commands, paths, and variable names that match the actual delivered code. Do not invent implementation-specific commands in advance or leave essential setup steps as TODOs. Validate the documented fresh-install path and report any step that could not be tested.

## 10. Implementation stages and acceptance checks

Implement incrementally: schema/Auth; role access; shared UI; trucks/drivers/assignments; coding; dispatch; delivery; attendance; maintenance; dashboard; reports/notifications/settings; maps; responsive/motion polish; fresh-install verification/cleanup; packaging.

For each feature, build data model and backend validation first, then service integration and UI with loading, empty, error, and success states. Do not keep mock-data fallbacks once a backend feature exists. Missing configuration must not masquerade as a successful live demo.

Verify:

1. Clean project creation from delivered migrations and documentation; build includes every HTML page.
2. Admin and driver sign-in/out, recovery, disabled accounts, direct URLs, and rejection of forged roles/cross-driver access.
3. Negative RLS tests using anon and actual driver credentials, not only service-role tests; storage and RPC access tests as well.
4. Truck CRUD/archive/restore, safe deletion, driver account creation, and assignment history.
5. Coding by area, weekday, digit, time, inactive rule, missing policy, and midnight boundary.
6. Concurrent/overlapping dispatch attempts, rescheduling, driver conflicts, truck maintenance restrictions, and overdue active trips.
7. Delivery/log atomicity and idempotency; terminal status checks; admin and driver views reconcile after disconnect/reconnect.
8. Concurrent time-ins, invalid time-outs, overnight duration, and timezone/date filtering.
9. Maintenance report uploads, private-image access, admin queue updates, service completion, and truck eligibility changes.
10. Accurate KPI/report calculations, exports, date filters, pagination, and zero-record cases.
11. Weak-network failures, safe retries, stale UI indicators, no fake success, and preservation of input.
12. Visual comparison against every screenshot including tabs/modals; desktop/mobile layouts, keyboard use, reduced motion, sidebar, and chart/map sizing.
13. Netlify production build with direct page reloads, correct Auth redirects, accessible functions, and no bundled secrets.

Use focused automated tests for important invariants and permissions plus browser checks for the UI. Record actual commands/results, untested paths, and remaining blockers in TESTING.md. Do not describe configuration templates or unexecuted tests as verified production readiness.

## 11. Final deliverables

Deliver a complete source ZIP containing readable frontend code, all separate HTML pages, reusable components, migrations, RPC/RLS/Storage/Realtime configuration, Edge Functions, dependency lockfiles, config examples, and documentation. Include supplied screenshot references in a docs/reference/ folder when available and permitted, excluded from the website build. Include no live credentials, real database dumps, node_modules, redundant old versions, or temporary artifacts.

README.md must be the complete, self-contained setup entry point, not just a short overview or a link to other guides. State the languages and architecture, prerequisites, and full setup/build/deploy sequence. EDITING_GUIDE.md must map each page to its HTML/CSS/JS and show where to change the sidebar, theme, motion, company branding, validations, service calls, and SQL rules. DATABASE.md must explain relationships, statuses, grants/RLS, RPC responsibilities, and timezone handling. SCREENSHOT_MAP.md must track coverage and intentional differences. CLEANUP.md must explain removed files and replacements.

Conclude with the source download, what works, how to run it, how to deploy it, required user-supplied configuration, verified test results, and any unresolved blockers. Do not stop after generating a plan when asked to implement this prompt.

## Official implementation references

Recheck current documentation during implementation:
- https://supabase.com/docs
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/functions/auth
- https://supabase.com/docs/guides/realtime
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/deployment/going-into-prod
- https://vite.dev/guide/
- https://docs.netlify.com/
