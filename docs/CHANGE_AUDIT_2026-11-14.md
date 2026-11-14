# Workflow correction change audit

Date: November 14, 2026. Starting review: [SYSTEM_REVIEW_2026-11-14.md](SYSTEM_REVIEW_2026-11-14.md), source baseline `8cb6fdf`.

## Scope and result

Implemented the application corrections from all 19 numbered findings, including the supporting recovery controls, permissions, audit data, reporting definitions, discoverability and release checks. The table below explains the change, its purpose and verification. Operational acceptance that requires an authenticated browser, hosted test accounts, SMTP or a separate recovery project remains explicitly pending.

Messaging remains deferred. Optional business modules from the original review were not treated as missing requirements. Existing missed trips and long-open shifts were preserved for an administrator to assess; no check-out time or cancellation outcome was invented.

## Change ledger

| Original finding | What changed | Why and how it closes the implementation gap | Verification |
| --- | --- | --- | --- |
| 1. Historical vehicle/service access | Service RLS now allows the current driver or the submitting driver of a linked report. Truck RLS grants current assignment access only. Dispatch/report/service history retains minimal vehicle identity snapshots. | Former drivers retain their own records without permanent access to a truck's later mutable details or unrelated services. | Authenticated PostgreSQL tests cover former/current/inactive drivers and retained historical overview rows. Effective policies checked live. |
| 2. Reviewed reports disappear | Assessment updates priority/reviewer/time while the issue stays Open. Scheduling moves it to Scheduled; service cancellation returns it to Open. Legacy unscheduled Reviewed records are reopened by migration. | An assessed but unscheduled issue keeps its Schedule action in the requested Open-only inbox. | Review → Open → Schedule → Cancel → Open integration regression. |
| 3. Stale route coordinates | Address input clears that endpoint's coordinates/match. A database trigger also clears unchanged old coordinates when its address changes. | The map cannot silently reuse the previous endpoint under a newly edited address. The unchanged endpoint is preserved. | Database edit regression verifies the changed endpoint is cleared and the other remains. Existing route-resolution tests pass. |
| 4. Forgotten attendance | Added Correct times with Manila inputs, required reason, original-value comparison, future/order/overlap checks, driver notification and Change history. | Admins can recover a forgotten check-out without direct database editing. Stale corrections cannot overwrite a newer session. | Own-driver denial, future/overlap/stale rejection, original/new values, admin actor/reason and driver notice tested. |
| 5. Availability disagreements | Future maintenance cannot enter In Progress early. Future maintenance uses the shared dispatch interval conflict rule; missed unstarted trips do not block unrelated future windows. Readiness checks now appear in selection, current status and departure. | Removes “Available but cannot depart” inconsistencies for the reproduced cases while retaining protection for actual ongoing work. Missed work is surfaced for explicit disposition. | Backend regressions plus live function installation/security checks. |
| 6. Cancellation vehicle disposition | Maintenance approval requires unavailable-pending-assessment or assessed-safe availability, plus an assessment note. It commits with cancellation, shows other affected trips, and includes vehicle instructions in driver confirmation/details. | Approving a trip cancellation no longer silently assumes the vehicle is usable. Later trips remain available for deliberate admin review. | Approval without assessment rejected atomically; Out of Service outcome, request state and contextual notification tested. |
| 7. Mislabelled report values | Replaced incorrect truck/delivery-hours labels with actual on-time cohort, attendance-hours and current unavailable-fleet percentage labels. Added definitions and persistent applied-range captions. | Users can distinguish counts, percentages, attendance and trip time, including after a failed refresh. | Source/DOM/build checks; metric calculations exercised by database tests. Rendered visual check pending. |
| 8. Date boundary/cohort errors | Preserved and labelled scheduled-trip cohorts. Added completed/cancelled-in-period measures. Completed attendance clips to the selected Manila interval; Attendance export uses that same clipping. Deliveries export uses actual completion dates. | An overnight shift contributes only its overlapping hours, and a month-boundary completion remains discoverable without silently redefining historical cohort statistics. | October 31 → November 1 trip/session regression; summary/export parity tested. |
| 9. Centavos rounded away | Currency displays up to two decimal places, retaining centavos and whole-peso readability. | Visible amounts agree with stored decimal costs. | ₱100.50, ₱100.01 and ₱100 formatting regressions. |
| 10. Expiry changes bypass departure | Known licence/registration expiries are checked at booking and departure. Document changes notify affected scheduled drivers. Needs Attention highlights missing/near/expired dates and blocked bookings. | Editing a document after booking cannot make the old eligibility decision permanent. Missing dates remain warnings under the existing policy. | Book → shorten expiry → reject departure tested for licence and registration; UI readiness guard tested. |
| 11. Legacy milestone bypass | Not Yet Delivered requires a previously departed On the Way trip; On the Way can only start a Scheduled trip. | A running status can no longer be created without a departure milestone through the command API. | Direct authenticated transition-bypass regression and existing lifecycle suite. |
| 12. Save versus refresh failure | Forms retain committed operation identity, retry only the read after a successful save, expose recovery outside closed dialogs, and lock editing/duplicate submission while pending. Cancellation refresh now runs after its mutation. | A failed refresh is no longer presented as an unsaved change that should be created again. Uncertain mutation responses reuse the existing request key. | Committed-save/failed-refresh, lost-response retry and repeated-submit regressions. |
| 13. History and notification reachability | Added searchable, date/status-filtered trip history and paginated request decisions. Notifications have Previous/Next and Unread only with full-inbox counts. Failed page/filter changes retain committed selection. | Older closed trips, exact cancellation outcomes and older unread notifications remain reachable. | Recipient-scoped paging tests, exact-record links, existing notification reconciliation tests, history components/build. Browser interaction pending. |
| 14. Maps block essential controls | Route/map, coding and secondary trip history load independently of core delivery initialization; cancellation pending state remains an essential guard. | Slow external routing does not hold the whole operational page behind the logo. | Driver page initializes while the mocked route provider remains unresolved. |
| 15. Interruption/draft recovery | Added offline/last-synced/retry feedback, back/forward reconnection, unsaved-change warning, explicit one-day session report drafts and retained upload paths. Drafts are owner/vehicle scoped and clear on save/logout. Submissions compare expected truck context. Uploads reconcile uncertain responses at the same private path. | Interrupted work can be recovered without pretending it was submitted. Reassignment cannot silently attach a draft to another truck. Network retries do not create a new photo object each time. | Connectivity/BFCache simulation, draft scope/expiry/clearing, upload timeout reconciliation, wrong-context rejection and cross-owner/path tests. |
| 16. Incomplete audit details | Whitelisted row changes retain before/after values, source table, actor and reason. Added per-record Change history and audit details. Trusted provisioning/deletion retains initiating-admin attribution. | Investigations can reconstruct consequential changes without logging passwords, tokens or whole request payloads. | Correction audit values and provisioning/Auth-deletion actor tests; four new audit columns verified live. |
| 17. Grants/schema drift | Revoked browser mutation grants on public tables/views and updated default grants. The unexplained legacy admin_id relation is retained, RLS-protected and quarantined from browser access. | Removes unnecessary privilege without deleting an unexplained production table. Its business purpose remains an ownership question. | Live: zero browser mutation grants, zero admin_id browser grants, zero tables missing RLS, zero unsafe views, zero anonymous application-RPC grants. |
| 18. Caps, exports and scaling | Driver assignment is queried directly. Roster/config loads use deterministic pagination. Truck choices search across loaded fleet data while mounting 20 matches plus the selected truck. Record CSV exports use one bounded server statement snapshot. Added a synthetic 2,000-truck profile. | Removes hidden 50/100/500-record selection omissions and cross-page export inconsistency. Rendering remains bounded. The 50,000-row ceiling is explicit. | Large-selector test, snapshot validation/authorization tests and measured local profile. True hosted contention remains unverified; the correctness lock is retained. |
| 19. Release/operational readiness | Added GitHub Actions and Netlify verify gates, Node 24 requirement, updated guides, a local restore exercise, expanded security checks, controlled cleanup precondition, and sanitized Edge request references. Saved an encrypted pre-deployment logical recovery snapshot. | Releases now run the real regression suite before publishing and operational evidence is distinguished from an unperformed hosted/browser test. | Complete verify gate, type check, local restore, deployed-function 401 checks and live permission audit. Hosted recovery/SMTP/Storage transfer still require staging. |

## Supporting corrections found during implementation

- Cancellation handoff drafts now include the driver identity and expiry, and legacy draft keys are cleared on sign-out. Replacing a photo removes the old draft reference, avoiding accidental reuse of the previous evidence.
- Report and cancellation submissions include the expected truck. The official UI blocks stale report context after reassignment and requires a reload.
- Historical records use minimal snapshots because preserving history through an inner join must not require access to the truck's current private details. Existing snapshots are backfilled from identity available at migration time; earlier unrecorded identity changes cannot be reconstructed.
- Closed trips show historical coding context instead of attempting current eligibility against a former truck.
- Closing a nested modal reconciles body scroll locking with any dialog that remains open.
- Manual reports retain the applied summary range and separately label record ranges; changed inputs alone do not relabel a previously loaded summary.

## Database and Edge release

Six new ordered migrations were applied to the linked project, after a dry run:

1. `20261115000000_workflow_gap_corrections.sql` — permissions, inbox lifecycle, audit fields, attendance correction, vehicle assessment, route guards and grants.
2. `20261115010000_reporting_and_attention.sql` — cohort/event definitions, clipped attendance and exception view.
3. `20261115020000_audit_attribution_and_readiness.sql` — trusted admin attribution, document-change notices and required dispatch-change reasons.
4. `20261115030000_snapshot_exports.sql` — bounded, validated, admin-only statement-snapshot exports.
5. `20261115040000_historical_record_snapshots.sql` — minimal historical vehicle identity and current-assignment-only mutable truck access.
6. `20261115050000_consistent_readiness_and_feedback.sql` — consistent document readiness, stale report context guards and clearer feedback.

Both `manage-driver` and `route-proxy` were deployed. Unauthenticated HTTP probes returned 401 and a request reference for each. These are negative-access checks, not authenticated browser acceptance tests.

No production attendance times were guessed, no missed delivery was automatically cancelled, and no stored evidence was deleted. Schema cleanup preserves the legacy relation for ownership review.

## Verification evidence

| Check | Executed result | Limit |
| --- | --- | --- |
| Unit/component suite | 100 passing tests | DOM/mocked-provider coverage, not rendered browser acceptance |
| Database integration | All existing and new workflow/privacy regressions passed after every migration | Local PostgreSQL with synthetic Auth/Storage fixtures; no hosted concurrency simulation |
| Type checking | Passed with TypeScript 5.9.3 and jsconfig.json | Applies the project's configured JSDoc checking scope |
| Source/build | 19 HTML entries checked; production build passed | Compilation does not prove visual correctness |
| Local restore | Identities, records, sequences, private-object metadata, separate byte checksum and RLS restored successfully | A synthetic PGlite archive; no hosted pg_dump/Auth/SMTP/Storage-transfer certification |
| Production permissions | All missing-RLS/unsafe-view/browser-write/anonymous-RPC counts zero | Read-only metadata verification |
| Production invariants | Scoped service policy and three snapshot columns installed; zero stranded Reviewed reports | Existing exceptions still need operational assessment |
| Edge negative access | Both functions reject unauthenticated calls with 401 and request reference | Driver/admin positive authorization needs test accounts |

The live permission check was captured November 14 at 20:24 Manila. It still found **two missed schedules and two shifts open over 24 hours**. The new tools make those records actionable; actual outcomes need an administrator's evidence and decision.

## Capacity baseline and recovery record

Five samples on a synthetic local 2,000-truck fleet produced these medians: fleet first page **5.7 ms**, exception first page **221.6 ms**, and fleet snapshot **384.8 ms**. They are local query measurements, not hosted latency, throughput or advisory-lock contention guarantees. The global write lock remains deliberately intact pending a real multi-connection staging test.

The pre-deployment logical snapshot includes 23 application/Auth/Storage-metadata tables plus function/view/policy/constraint information. It is encrypted with Windows current-user DPAPI and was decrypted/checksummed successfully. It is in ignored `.local-backups/pre-gap-fixes.consistent.dpapi`, outside the release. Standard pg_dump could not run because Docker/Podman is unavailable. This local snapshot is machine/user bound, excludes actual Storage file bytes and platform configuration, and does not replace a company-owned portable backup and hosted recovery drill.

The release branch configures GitHub Actions and Netlify to run `npm run verify`. [GitHub CI passed for code commit 8d5c783](https://github.com/allaniii/centritruck-v3/actions/runs/43595673287).

## Frontend publication status

The implementation is committed and pushed on `beebum`. The production site's HTML still references the previous frontend bundles; the new dashboard, driver-history and report-range bundles were not observed as published. `main` has separate login/editor changes and is not an ancestor of the release branch. Integration was proposed and declined, so no merge or push to `main` was performed.

The six database migrations and both Edge Functions **are deployed**. Until an approved frontend publication, the previous production UI may not expose the new inputs required by changed server workflows, including cancellation reasons and maintenance approval assessments. Use a local preview of `beebum` to inspect the revised UI; do not describe the production frontend as updated.

Browser verification has not been started: it requires the user's approval. See [the follow-up review](FOLLOWUP_REVIEW_2026-11-14.md) for the remaining acceptance plan and product decisions.
