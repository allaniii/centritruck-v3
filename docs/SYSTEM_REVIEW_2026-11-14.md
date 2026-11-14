# CentriTruck system and workflow review

Reviewed: November 14, 2026, Asia/Manila. Source baseline: `6f1ee12`.

## Outcome and scope

Sunday now appears first in the activity heatmaps. Day headings, dates, activity totals, and selected-cell details use the same Sunday-first indexing. For the supplied November 8–14 example, November 8 belongs in the first column. The calculation still covers the rolling last seven days; it has not been changed to a calendar-week report.

The rest of this document is a review for approval, not a record of additional fixes. It covers admin and driver workflows, frontend behavior, effective database functions and permissions after all migrations, notifications, reporting, recovery, deployment, and operational readiness. Messaging remains deferred.

The system has a useful operational foundation. The main priority is closing gaps between existing modules before adding more modules. Several individually working actions leave the next person without a clear next action or leave another module showing a different interpretation of the same state.

## Evidence and verification limits

- All 91 automated unit/component tests passed, as did the database integration suite, production build, and source checks covering 19 HTML files.
- Applied all migrations to a disposable PGlite database and exercised authenticated admin/driver commands to reproduce the workflow and permission findings below. These probes used synthetic records; they did not change production data.
- Read-only production checks found **two expired schedules still marked Scheduled** and **two open attendance sessions older than 24 hours**. These counts are a snapshot, not proof that every record should be cancelled or closed.
- Production had zero reviewed reports without an active linked service, zero future-dated In Progress services, zero pending cancellation requests, and zero overdue running trips at the time checked. Relevant defects below are reproducible even where no current production record exhibits them.
- Read-only production security checks found no public tables without RLS, no views missing invoker security, no anonymous RPC execution grants, and a private maintenance-image bucket. The historical-access finding and schema drift described below were also confirmed against live policy definitions.
- The production-dependency audit reported zero known vulnerabilities. This was `npm audit --omit=dev`, not a penetration test or an audit of development dependencies.
- The Sunday-first order was verified in the published JavaScript asset. An interactive browser surface was unavailable. I did not visually inspect the live pages at desktop/mobile sizes or perform authenticated browser acceptance tests. Focus behavior, touch interactions, network interruption, email delivery, and hosted concurrent operations still need that verification.
- The live security test script was not run: it performs writes and belongs in an isolated test project. Recovery/backup restore drills, hosted authentication settings, provider quotas, and real load behavior were not verified.

## Existing workflow inventory

| Area | Working foundation | Main remaining gap |
| --- | --- | --- |
| Accounts | Role-aware portals, personal profile/password/preferences, server authorization | Complete recovery/invitation acceptance testing; future permission granularity is a separate product choice |
| Fleet and drivers | Assignment, availability, archive/deactivation guards, licence and registration records | Historical access scope; consistent readiness and exception handling |
| Dispatch | Multiple scheduled trips, overlap checks, route lookup, eligibility, admin cancellation | Missed-trip disposition; location edits can retain old coordinates |
| Driver delivery | Rotating queue, stable delivery identity, departure/completion, cancellation request and decision details | Searchable past trips; legacy status transition; progressive loading |
| Maintenance | Shared filters, alerts and report inbox, linked services, schedule/history, photos | Reviewed unscheduled reports lose the normal scheduling action; cancellation handoff |
| Attendance | Check-in/out, one-open-session protection, admin viewing/export | No audited correction path for a forgotten check-out |
| Notifications | Contextual cancellation decisions, exact request links, unread counts, dismissal | Older entries are inaccessible beyond the latest batch |
| Reporting | Date filters, charts, summaries, CSV exports, driving activity | Incorrect labels and inconsistent time/cohort definitions |
| Reliability | Idempotent commands, database constraints, realtime plus polling, extensive automated checks | Save-versus-refresh errors, slow-provider loading, operational test gates |

## Findings to address first

Priority describes the recommended implementation order, not a claim about a legal requirement or an incident. P1 means address before expanding the workflow; P2 means address in the next reliability/usability pass; P3 means plan or measure as use grows.

### 1. P1 — Historical truck access includes later unrelated maintenance records

**Confirmed permission defect.** `private.owns_truck` accepts a driver's current assignment, any historical dispatch on that truck, or a maintenance report by that driver. The service read policy then grants access to all service records for the truck. A former driver can read a later service record, including notes/cost fields exposed through the service overview.

Evidence: `supabase/migrations/20261020110957_centritruck_initial.sql:178` and `:203`. Reproduced with an authenticated former driver in the disposable database and confirmed the effective live policies still use this relationship.

**Recommended outcome:** retain access to the driver's own history, but define service access using the relevant assignment/record rather than permanent truck ownership. Decide which service fields drivers actually need. Test former driver, current driver, unrelated driver, inactive account, and admin separately. Do not remove access to legitimate past delivery records as a side effect.

### 2. P1 — Reviewing an unscheduled report removes its normal scheduling action

**Confirmed workflow defect.** The Driver Reports inbox correctly follows the requested Open-only presentation. However, Review defaults to changing a report to Reviewed even when no service is scheduled. The report leaves that inbox. Cancelling a linked service also returns its report to Reviewed, rather than restoring an actionable item in the inbox.

The report is not deleted: counters and truck/fleet context can still expose it. The problem is loss of the usual Review/Schedule path at exactly the point work remains outstanding.

Evidence: `src/js/pages/admin/maintenance.js:64` and `:149`; backend `report_review` and `service_cancel` in the initial migration, lines 426–467. Local probe: after review, one unscheduled Reviewed report existed and the Open inbox returned zero rows. No such stranded reports were found in the live snapshot.

**Recommended outcome:** keep the Open-only inbox and make “reviewed” assessment metadata until a service is scheduled or the issue is explicitly resolved. Alternatively define an actionable Unscheduled state that includes reviewed items. The first option best preserves the requested simple presentation. Cancelling maintenance must restore the scheduling action unless an admin explicitly resolves the underlying issue.

**Acceptance:** report → review → schedule remains reachable; cancel service → report is actionable again; resolve without service requires an explanation; counts and driver feedback agree.

### 3. P1 — Changing an address can leave the route pointing to its old coordinates

**Confirmed defect.** Dispatch editing retains saved coordinates. Editing the pickup/destination text does not invalidate them. The route resolver trusts valid saved coordinates, so a new destination label can be displayed with the old route endpoint.

Evidence: `src/js/pages/admin/dispatch.js:227` and `:260`; `src/js/components/route-locations.js:7`. A local resolver probe confirmed that changing the address retains the old endpoint and bypasses lookup.

**Recommended outcome:** changing either address clears that endpoint's coordinates and previous match. Ask the admin to confirm a fresh match when necessary; show whether a location is confirmed or estimated. Preserve the other unchanged endpoint. Verify saved, edited, ambiguous, failed-lookup, and reopened-form cases.

### 4. P1 — Forgotten shifts have no admin correction workflow

**Confirmed recovery gap, with live records requiring review.** Attendance supports driver check-in/out, but the admin page only views/exports. The attendance command requires a driver account and records server time. Admins cannot correct a forgotten check-out. An open shift also prevents driver deactivation.

Evidence: `src/js/pages/admin/attendance.js`; attendance and driver-save branches in `supabase/migrations/20261020110957_centritruck_initial.sql:406` and `:474`. Two live shifts exceeded 24 hours. A local admin correction attempt was rejected.

**Recommended outcome:** an authorized admin can correct an attendance interval with a required reason, original values, actor, and timestamp retained in audit history. Validate overlap and chronological order. Notify the affected driver. Flag suspiciously long shifts for review; do not silently close them or assume a maximum shift policy.

### 5. P1 — Availability and exception rules disagree across workflows

**Two reproduced inconsistencies:**

1. A future service can be changed to In Progress immediately. The fleet can still display the truck as Available because its planned start is in the future, while departure checks reject it because any In Progress service blocks departure.
2. A missed Scheduled trip can be ignored when booking a later trip but can block a non-overlapping future maintenance service through an unconditional overdue-dispatch check. Two expired Scheduled records were present live.

Evidence: `src/js/components/maintenance-service.js:20`; `supabase/migrations/20261106010000_multiple_schedules.sql:25` and `:87`; effective service-save/departure branches originating at initial migration lines 393 and 448. Local probes reproduced both cases. No future In Progress service was present live.

**Recommended outcome:** share an explicit definition of planned time versus actual work. Either starting maintenance records an actual start now or disallow starting before the allowed window. Represent missed departures as an admin exception with Reschedule/Cancel actions and a reason; preserve historical timing. Use consistent interval rules across fleet status, assignment, dispatch options, maintenance scheduling, and driver departure. Running overdue work must remain protected.

### 6. P1 — Maintenance-related cancellation needs an explicit vehicle disposition

**Product/workflow decision, not proof that every maintenance report must block a truck.** Approval cancels the delivery and releases its reservation. It does not require an admin to decide whether the truck should remain Available. A maintenance-linked request can therefore be approved while the affected truck is available for another dispatch. The review dialog already cautions admins to assess this separately, but that handoff depends on memory.

Evidence: `src/js/components/cancellation-review.js`; `supabase/migrations/20261112000000_cancellation_requests.sql`. Reproduced locally after approval.

**Recommended outcome:** in approval, require an explicit choice such as “Mark truck unavailable pending assessment” or “Assessed safe to remain available,” with a note for the latter. Show the related open report and affected queued trips. Keep the cancellation decision and the vehicle decision distinct and recorded. Do not automatically cancel every later trip: offer a deliberate reschedule/reassignment review.

**Benefit:** the admin sees the complete operational consequence; the driver receives both the trip decision and clear instructions about the truck.

## Reporting and state integrity

### 7. P2 — Several report labels describe different measurements from their values

- “Active Trucks” displays the on-time-delivery percentage.
- “Completed Hours Delivery” displays completed attendance hours, not driving/delivery hours.
- “Unavailable Trucks” displays a fleet percentage rather than a truck count, and it is a current snapshot alongside date-filtered measures.

Evidence: `admin/reports.html:47`, `:54`, `:61`; `src/js/pages/admin/reports.js:26`.

Rename these to their real measurements, include units and period/snapshot context, and show a meaningful empty denominator. Definitions should be consistent on the dashboard, report page, and CSV output.

### 8. P2 — Report period boundaries can omit or misattribute work

`report_summary` selects delivery cohorts by scheduled `starts_at`, whereas some dashboard operations use completion time. A trip scheduled October 31 and completed November 1 is absent from the November 1 delivery cohort. Attendance totals select sessions by check-in date and count the entire completed session, rather than clipping its overlap to the report range.

Evidence: `supabase/migrations/20261020110957_centritruck_initial.sql:579`. Local boundary probe: a trip completing November 1 was not counted in that day's cohort; an overnight attendance session contributed zero to November 1 despite two hours of overlap.

Choose and label the intended definitions: “deliveries completed in period” versus “outcomes of trips scheduled in period” are both useful but different. For hours worked within a period, calculate interval overlap. Test overnight, month-end, Manila timezone, still-open intervals, and cancelled trips. This is partly a definition decision, so do not silently rewrite historical metrics.

### 9. P2 — Money displays round away stored centavos

`src/js/utils/format.js:40` sets maximum currency fraction digits to zero, although database cost fields preserve decimals. The local formatter displayed ₱100.50 as ₱101. This can make the visible figure disagree with stored/exported values. Preserve centavo precision when present and use consistent formatting in details, totals, and exports.

### 10. P2 — Licence changes do not revalidate already-booked departures

Booking checks licence expiry against the planned trip, but departure does not repeat that check after profile changes. A local probe booked a valid trip, shortened the driver's expiry through the admin command, and then successfully departed. Missing expiry values are also accepted. Registration expiry is recorded but is not a complete readiness/reminder workflow.

Decide the company's readiness policy explicitly, then enforce it at relevant transitions and warn about affected scheduled trips when records change. Whether attendance check-in is required before departure is also a policy decision: it currently is not required. This review does not infer a legal rule from those fields.

### 11. P2 — A legacy status can bypass the departure milestone

The backend permits a driver to change Scheduled directly to Not Yet Delivered without recording departure. The frontend groups that legacy status with running trips, but duration/activity calculations depend on a departure timestamp.

Evidence: delivery branch in `supabase/migrations/20261020110957_centritruck_initial.sql:379`. The authenticated local probe produced that state with `departed_at = null`.

Define allowed server-side transitions independently of the UI: Scheduled → On the Way → Delivered, with separately authorized cancellation and an explicit meaning for any failed/undelivered status. Retain a deliberate migration path for legacy records rather than relabelling them blindly.

## Recovery, discoverability, and performance

### 12. P2 — A refresh error after a successful save can invite a duplicate operation

`handleForm` rotates the idempotency key after a successful mutation, then runs the refresh callback inside the same failure handler. If saving succeeds but refreshing fails, the user receives an error and can retry with a new key. Backend idempotency cannot deduplicate two different keys representing the same intent.

Evidence: `src/js/components/ui.js:220`. A local DOM probe confirmed a successful submission followed by a failed refresh permits another submission with a different key. This demonstrates the client behavior, not a claim that a production duplicate occurred.

Separate “saved successfully; could not refresh” from “save failed.” Retry the read, keep the saved record identity, and retain the appropriate key during uncertain network outcomes. Test timeout after server commit, refresh failure, repeated clicks, and recovery after reconnection.

### 13. P2 — Past trips and older notifications are difficult or impossible to retrieve

Drivers get their outstanding queue and, when it is empty, a single recent completed/cancelled trip. There is no general searchable trip/request history. Notifications load the latest 30 entries while the unread count covers the full set; there is no next page to reach older unread items.

Evidence: `src/js/pages/driver/delivery-status.js:137`; `src/js/services/notifications.js:21`.

Add a compact My Trips view with status/date/search filters and persistent request outcomes. Add notification pagination or Load more and an unread filter. Opening an item should preserve its exact record context, including cancelled trips, rather than silently switching to a different delivery. Keep the active-trip action immediately available.

### 14. P2 — Slow maps can hold the whole page on the loader

Boot waits for page-module initialization before removing the loader. Delivery initialization waits for route/coding/history work as well as core trip data. A slow map/provider can therefore delay access to essential controls despite usable delivery data.

Evidence: `src/js/boot.js:10`; `src/js/pages/driver/delivery-status.js`; `src/js/components/route-map.js`.

Reveal the authenticated page when essential trip data is ready. Load the map and secondary charts in their own skeleton panels with independent errors/retry. The pulsing logo remains suitable for initial authentication; it should not stand in for every secondary request. Respect reduced motion and show a useful error when core data cannot load.

### 15. P2 — Connectivity and draft recovery need an explicit user experience

Realtime plus polling is a useful fallback, but the interface does not consistently expose the last successful refresh or stale/offline state. Most report/form drafts are not recoverable after an interrupted session. Photo-upload interruption also needs a deliberate retry/cleanup policy.

First add last-synced/error feedback, recoverable drafts where appropriate, and a safe retry path. Do not claim a status update succeeded before server acknowledgment or silently queue departure/completion mutations offline. Browser acceptance should include reload, background/resume, back navigation, provider timeout, and disconnect during submission. Sensitive drafts need appropriate retention and clearing on logout.

### 16. P2 — Audit history explains the action but not enough of the change

The audit record stores actor/action/record/time, but lacks structured before/after fields and a consistent reason. Driver provisioning/deletion paths also need consistent initiating-admin attribution. This limits investigation of changed schedules, corrections, availability decisions, and account changes.

Evidence: audit schema/command logging in `supabase/migrations/20261020110957_centritruck_initial.sql`; `supabase/functions/manage-driver/index.ts`.

Add focused, sanitized changes and reasons for consequential operations. Keep original values for corrections. Never log passwords, tokens, or unrestricted request payloads. Make the audit entry reachable from the affected trip, truck, shift, or report.

### 17. P2 — Production has schema/grant drift that should be reconciled

Read-only inspection found 24 authenticated INSERT/UPDATE/DELETE grants: 18 on six invoker views, three on cancellation_requests, and three on an unversioned `public.admin_id` table. Both base tables have RLS; cancellation_requests has only a read policy and admin_id has no policies. The extra grants alone therefore do **not** demonstrate a working write bypass.

The concern is unnecessary privilege and a live table absent from the migration baseline. Determine admin_id's purpose before changing it. Reconcile intentional schema in migrations, revoke unnecessary write grants, and make future grant defaults explicit. Verify both privileges and RLS together. Do not delete an unexplained live table as cleanup.

### 18. P3 — Data caps and serial execution will need measured scaling work

Driver state searches the first 50 visible trucks for the current assignment. Historical visibility can make that incomplete over time. Some admin selectors use bounded lists; notifications/history have fixed limits. Export pagination needs stable tie-breaking and a clear policy for concurrent changes. A global advisory lock serializes commands, which protects integrity but may become a bottleneck as fleet activity increases.

Evidence: `src/js/services/driver.js:9`; list/export utilities and effective command function.

Query the current assignment directly, add searchable server-side selection/pagination, and use deterministic ordering. Measure representative fleet sizes and concurrent driver actions before changing lock strategy. Keep the queue's small rendered card count; supporting many pending jobs does not require rendering every card at once.

### 19. P2 — Release documentation and automated gates lag the implementation

The repository's testing/user/deployment material describes older screens, test counts, and assumptions. New account and cancellation flows need current instructions. No repository CI workflow was present, and Netlify's build command runs the build without the test/database/source-check suite.

Update release-specific guides and add an automated test gate before publishing. Establish a separate test database and a repeatable browser smoke test for both roles. Verify password recovery emails, storage authorization, restore procedures including uploaded files, and production error monitoring. Existing written procedures are not evidence that a restore or recovery path was exercised.

## Feature additions worth considering after the fixes

| Addition | Concrete example | Admin benefit | Driver benefit |
| --- | --- | --- | --- |
| Needs Attention view | Missed departure, long-open shift, unscheduled assessed report, ageing cancellation request | One place to resolve exceptions instead of comparing modules | Fewer unexplained blockers and faster decisions |
| Linked cancellation follow-up | Engine-related approval opens a vehicle disposition and affected-trip review | Avoids immediately reusing a truck that still needs assessment | Clear instruction about whether the vehicle can be used |
| Trip/request history | Search a cancelled trip and see who approved it and when | Less repeated support and stronger traceability | Can verify outcomes after notifications leave the latest batch |
| Progressive loading and connectivity feedback | Trip controls load while the map is still retrying | Fewer ambiguous reports of a broken portal | Useful on weak mobile connections |
| Document expiry reminders/readiness summary | An upcoming expiry highlights affected bookings | Time to renew or reassign before departure | Clear reason when a trip cannot begin |
| Audited attendance correction | Admin records a forgotten check-out with evidence/reason | Accurate records without database intervention | Correct hours and visible explanation |

The most useful inspiration from PickleTrack is structural: predictable navigation, short task-focused forms, obvious current state, and a clear next action. In CentriTruck, that means connecting existing records and resolving exceptions, rather than copying inventory/finance modules into a different business workflow.

Additional capabilities need a demonstrated business requirement before design: proof of delivery (recipient/photo/signature), failed-attempt and delay reasons, multi-stop/partial delivery, mileage-based maintenance, fuel/cost tracking, and separate dispatcher/mechanic permissions. They are options, not defects established by this review. Live GPS is also a separate integration; the current map is route planning and already discloses its limitations. Messaging remains on hold.

## Suggested implementation order and acceptance

1. **Correct access and handoffs:** historical service permissions; actionable reviewed reports; route-coordinate invalidation; consistent availability rules; explicit maintenance-cancellation disposition. Include backend negative tests and complete admin → driver round trips.
2. **Provide recovery and trustworthy totals:** attendance correction, save/refresh distinction, status-transition enforcement, metric labels/definitions, and decimal money. Agree on the few business policies first; preserve historical records.
3. **Reduce learning and mobile friction:** Needs Attention, trip/request history, notification pagination, progressive loading, draft/connectivity recovery. Verify at narrow mobile and desktop widths with keyboard, touch, and reduced motion.
4. **Operational readiness:** reconcile schema/grants, improve audit attribution, add CI/test staging, update documentation, and execute recovery/restore/browser tests. Measure scaling before rewriting shared infrastructure.

For the heatmap specifically, Sunday-first display is complete. A future range-control improvement could offer clearly labelled “Last 7 days” and “This week” modes: on days other than Saturday, fixed weekday columns for a rolling seven-day range are not necessarily chronological. That is a separate presentation choice, not part of the Sunday reorder.

No audit finding was silently repaired, no production records were cancelled/closed, and no new module was added during this review. The next step is approval of a focused correction phase, with the remaining feature ideas kept separate.
