# Verification record and acceptance plan

Current release (November 14, 2026): use `npm run verify` as the local/GitHub/Netlify gate. It runs source checks, the expanded unit/DOM suite, migrated PostgreSQL workflow/security regressions, a synthetic local backup/restore exercise, and the 19-entry build. See CHANGE_AUDIT_2026-11-14.md for final executed results and FOLLOWUP_REVIEW_2026-11-14.md for checks still awaiting an approved browser/staging session. No browser acceptance is implied by compilation or DOM tests.

The October 21 figures below are a historical preparation record, not the current test count or deployment status.

Prepared 21 October 2026. This document separates executed checks from acceptance steps requiring a hosted project and a real browser. No external project was selected, modified or reset.

Final release checks repeated after a clean `npm ci --ignore-scripts`: all seven unit/DOM tests, all nine PostgreSQL integration groups, the 17-page production build and source checks passed. A second production build using `VITE_APP_BASE=/centritruck/` also passed, with nested asset paths verified.

## Executed checks

| Check                                | Actual result                   | Scope / limit                                                                                                                                                       |
| ------------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependency installation              | Passed with pinned package-lock | Node 24.19.0 / npm 11.9.0                                                                                                                                           |
| `npm test`                           | 7 tests passed                  | Formatting/Manila dates, CSV formula neutralization, safe DOM record rendering, accessible table region, empty state, Settings tab switching, 25-reference coverage |
| `npm run test:database`              | Passed                          | Delivered migration executed in fresh PGlite PostgreSQL; Auth and Storage system-schema fixtures supplied by test harness                                           |
| `npm run build`                      | Passed                          | All 17 HTML entries built by Vite 8.3.4                                                                                                                             |
| `npm run check`                      | Passed                          | HTML viewport/language, unique IDs, local links, JS syntax, migration presence and build-source isolation                                                           |
| Edge TypeScript syntax/transpilation | Passed for three files          | TypeScript 5.9.3 syntax check; no hosted Deno execution                                                                                                             |
| Supabase CLI help/version            | Verified                        | 2.121.0; migration creation/list, login/link, db push/dump, functions deploy and secrets set flags                                                                  |
| Reference inspection                 | All 25 images inspected         | Labeled contact sheets; not actual-app screenshot comparison                                                                                                        |

The PostgreSQL integration script executes positive and negative checks for:

- Fresh schema, constraints, policies, views, Storage bucket/policies and publication setup.
- Auth-trigger profiles and the rejection of `user_metadata` role escalation.
- Driver-only reads and rejection of direct profile/table writes and admin commands.
- Attendance idempotent retries, duplicate active shifts, invalid time-out and cross-driver isolation.
- Dispatch overlap, service conflict, assignment-change blocking and deactivation while active work exists.
- Cross-driver delivery denial, departure-before-delivery, Not Yet Delivered remaining active, terminal transition rejection and no duplicate history on retries.
- Report truck association, private image folder ownership, cross-driver image denial and linked-image deletion protection.
- Missing coding policy, matching digit/day, midnight-crossing windows and exact end boundaries.
- Service completion resolving a report, blocked dispatch during maintenance, history-safe archive/delete, restoration and immediate deactivation.
- Database-derived KPIs/cost totals, admin report access and anonymous table/RPC denial.
- Rescheduling overlap, invalid intervals, early departure, overdue unfinished-trip checks, overnight attendance duration and nontruncating sequence identifiers.

**What PGlite does not prove:** hosted Auth configuration, PostgREST behavior, true multi-connection races, actual Storage HTTP/file content, realtime websocket delivery, email, ORS requests, Edge runtime deployment, Netlify routing or browser layout. Fixtures simulate role/session context with PostgreSQL roles and `request.jwt.claim.sub`; they are not real hosted user credentials.

## Not executed here

- No Supabase cloud project was created or selected, so hosted migrations/advisors, actual account provisioning, Auth email and live API tests remain pending.
- No route-provider key was supplied; real geocoding/routing and quota behavior remain pending.
- Browser-control capability was unavailable in this managed environment. No local preview server or substitute browser was launched. Desktop/mobile rendered inspection, screenshots, keyboard interaction in a real browser, browser-specific layout and device tests remain pending.
- No Netlify deployment, production smoke test, load test or backup/restore drill was performed.
- The orphan-cleanup script is provided and source-checked; it was not run against hosted storage.

Responsive behavior, modal/drawer accessibility and reduced-motion CSS are implemented, but these are not a claim that the acceptance matrix below passed. This is a complete source implementation requiring configuration and acceptance testing, not a certified production deployment.

## Reproduce local automated checks

From the extracted project root:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run test:database
npm.cmd run build
npm.cmd run check
```

Database tests use a new in-memory database and no external credentials. They are safe to repeat. `npm run check` also checks `dist` when present. Runtime/browser tests require the configured app from README.md.

## Optional hosted negative tests

Use a dedicated disposable **test** Supabase project with the migration and Edge Functions deployed. Create two active driver users via the app, and close the first driver's active shift. Set these process-only environment variables using your secure local credential workflow:

```text
CT_TEST_URL
CT_TEST_PUBLISHABLE_KEY
CT_TEST_DRIVER_EMAIL
CT_TEST_DRIVER_PASSWORD
CT_TEST_OTHER_DRIVER_ID
CT_ALLOW_TEST_WRITES=yes
```

`CT_TEST_OTHER_DRIVER_ID` is the second driver's Auth UUID, not an email. Run:

```powershell
npm.cmd run test:live
```

This test uses the publishable key and a real driver's login, **not** a service-role key. It checks anonymous access, cross-driver reads, direct write rejection, private Storage folder isolation, denial of the admin-only Edge Function, five simultaneous time-ins (exactly one may succeed), and retry-safe time-out. It creates a shift for the test driver. Clean up only through the appropriate controlled test-project process; never run this against company production. Clear password variables afterwards.

Separately test concurrent dispatch creation from two administrator sessions: identical truck/driver and overlapping intervals must produce one committed record. Repeat with rescheduling, an overdue previous trip and concurrent maintenance creation. Verify logs and database state, not only toast messages. The code serializes these writes, but the actual hosted concurrency experiment is still pending.

## Browser acceptance matrix

Run at **320, 360, 390, 768, 1024 and 1440 CSS px**, plus the reference desktop sizes around 1910×1120. Include portrait/landscape and zoom. Check all administrator and driver pages, all Settings/Maintenance/Dispatch tabs, dialogs, filter states, empty data and populated tables.

| Flow                                                     | Desktop Chrome/Firefox | Android Chrome | iOS Safari |
| -------------------------------------------------------- | ---------------------- | -------------- | ---------- |
| Sign-in, error, recovery and role redirect               | Pending                | Pending        | Pending    |
| Drawer, backdrop, Escape and focus return                | Pending                | Pending        | Pending    |
| Trucks add/edit/view/assign/archive/restore              | Pending                | Pending        | Pending    |
| Driver create/edit/deactivate                            | Pending                | Pending        | Pending    |
| Dispatch form, filters, location matches and map         | Pending                | Pending        | Pending    |
| Maintenance tabs, scheduling, review and photo view      | Pending                | Pending        | Pending    |
| Attendance filters, table scrolling and CSV              | Pending                | Pending        | Pending    |
| Reports range/charts/export/print                        | Pending                | Pending        | Pending    |
| Company/account/coding forms                             | Pending                | Pending        | Pending    |
| Driver delivery confirmation and timeline                | Pending                | Pending        | Pending    |
| Driver time in/out, overnight history                    | Pending                | Pending        | Pending    |
| Driver image selection/progress/retry/history            | Pending                | Pending        | Pending    |
| Network loss/reconnect, stale state, no duplicate writes | Pending                | Pending        | Pending    |

For every tested viewport:

1. Confirm `document.documentElement.scrollWidth <= window.innerWidth`. Only labeled table regions should scroll horizontally.
2. Verify sidebar navigation becomes a modal drawer, background scrolling locks, every link remains reachable, Escape/backdrop closes it and focus returns to the trigger.
3. Ensure 44 px touch controls, visible labels/focus, readable 16 px mobile inputs, stacked fields and no actions hidden under the keyboard/safe-area inset.
4. Tab through dialog fields; focus must stay in the native modal and return to its opener. Test arrow/Home/End movement through tab controls.
5. Enable reduced motion and confirm content stays visible. Realtime refresh must not replay page entrances.
6. Test tables with long names/destinations and multiple pages, no rows, failed queries and a retry. Inspect summary counts against SQL, including filters and date boundaries.
7. Test charts/maps after resize. Map scroll-wheel zoom is disabled to avoid trapping page scrolling; touch controls and attribution must remain usable.
8. Trigger a recoverable save/network error. Input must stay intact; success must not appear before a server commit. Retry without duplicate logs/records.
9. Compare each mapped desktop section/dialog against `docs/reference/`, recording any accepted visual differences. No pixel-perfect claim has been made.

## Production smoke test

Follow README sections 10–11 with both roles, then reload every direct HTML URL. Verify the deployment includes only `dist`, contains no secret/server source and uses the production Supabase project. Check HTTPS, Auth redirects, SMTP, exact CORS origins, function permissions, private image access, realtime reconnection and a real provider route. Complete a separate backup/restore drill before relying on the system for company operations.
