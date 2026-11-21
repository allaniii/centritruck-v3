# Database and authorization

## Relationships

`auth.users → profiles → drivers`. Every newly created Auth account gets a driver profile and preferences in an Auth trigger transaction. Only a project owner can bootstrap an administrator. Admin-role profiles may retain an unused driver row; the driver directory and assignment validators exclude admin roles.

`trucks ↔ driver_truck_assignments ↔ drivers` stores assignment history. Partial unique indexes permit one current truck per driver and one current driver per truck. `dispatches` references both resources; delivery status logs reference dispatches. Attendance references drivers. Reports reference their submitting driver and the truck resolved at submission. Services reference trucks and optionally a report. Foreign keys preserve operational history.

| Table                       | Purpose / visibility                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| profiles                    | Server-controlled role and active flag; admins see directory, drivers see own active profile |
| drivers                     | License/contact details; own driver or admin                                                 |
| trucks                      | Mutable vehicle details; admin or currently assigned active driver                           |
| driver_truck_assignments    | Assignment periods and actor; own driver or admin                                            |
| dispatches                  | Planned interval, route, owner, lifecycle and actual timestamps; own driver or admin         |
| delivery_status_logs        | Immutable accepted transitions; authorized dispatch owner/admin                              |
| attendance                  | Server time in/out and Manila local start date; own driver/admin; audited admin corrections    |
| maintenance_reports         | Issue, retained vehicle association, image path and review; own driver/admin                 |
| maintenance_schedules       | Service records; current truck driver, submitting driver of linked report, or admin            |
| coding_areas / coding_rules | Company-wide policy configuration readable by active accounts                                |
| company_settings            | Company contact, threshold and default area readable by active accounts                      |
| notification_preferences    | Own preferences only                                                                         |
| notifications               | Own messages only; even admins cannot read other recipients' notices                         |
| audit_logs                  | Actor/action/record/time, whitelisted before/after fields and reason; administrator read only  |
| cancellation_requests       | Own request/decision/vehicle assessment or admin; immutable decision context                   |
| operational_attention       | Invoker view of actionable exceptions; admin-only results                                     |
| private.requests            | Retry/idempotency ledger, not exposed                                                        |
| private.rate_limits         | Route-proxy minute buckets, not exposed                                                      |
| private.driver_deletion_initiators | Short-lived deletion initiator attribution; not exposed                                 |

All application tables have RLS. Browser roles have SELECT only on application tables. They have no direct INSERT/UPDATE/DELETE permissions, so protected workflows cannot be bypassed. SQL writes enter `public.command(action,payload,request_id)`, a security-invoker wrapper around `private.command`. Its security-definer implementation has an empty search path, qualified references, revoked default execution, current authenticated actor checks, role/ownership validation and explicit action allowlisting. This privilege boundary is needed because browser roles deliberately lack direct write grants.

`private.actor_role`, `private.is_admin` and `private.owns_truck` are narrowly scoped definer helpers that avoid recursive profile RLS. They return no private row data and require an authenticated active actor. `private` is not a Data API schema. Authorization never uses editable `user_metadata` or a localStorage role flag. Signed-out static HTML contains no private records.

## Atomic command operations

| Action                                         | Actor               | Writes / invariants                                                                                     |
| ---------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------- |
| truck_save                                     | Admin               | Validated details; active trips block plate changes; in-progress maintenance prevents returning to Available |
| truck_archive / truck_restore / truck_delete   | Admin               | Ends current assignment on archive; blocks active work; deletion only without history                   |
| assign                                         | Admin               | Closes old current assignments and inserts new assignment atomically; blocks active dispatches          |
| dispatch_save                                  | Admin               | Checks active accounts/license/truck/assignment, coding and interval conflicts; multiple non-overlapping reservations allowed; rescheduling only while Scheduled |
| dispatch_cancel                                | Admin               | Requires reason; closes dispatch and appends status/audit history                                       |
| delivery                                       | Own driver or admin | Selected assigned schedule; start/end window, one ongoing trip, coding/maintenance/conflict checks; server timestamps and status log in one transaction |
| attendance                                     | Driver              | Driver lock, unique open shift, server time in/out                                                      |
| attendance_correct                             | Admin               | Reason, original-value comparison, overlap/future/time-order validation; audit and driver notice         |
| report                                         | Driver              | Resolves current truck; requires own uploaded photo; server assigns suggested priority                   |
| report_review                                  | Admin               | Confirms priority and review identity/time; requires notes; linked active service must complete first     |
| truck_availability                             | Admin               | Changes Available/Out of Service without silently closing affected dispatches                            |
| coding_schedule_save                           | Admin               | Atomically replaces one area's weekly rules; validates active dispatches before committing                |
| service_save                                   | Admin               | Service reservation/status/cost; conflicts blocked; completion resolves linked report                   |
| driver_save                                    | Admin               | Details and archive/restore; active shift/trips block deactivation                                      |
| settings / area_save / rule_save / rule_delete | Admin               | Persist configuration; policy changes revalidate active dispatches                                      |
| profile                                        | Self                | Name and notification preferences only, never role/email/ownership                                      |
| notification                                   | Recipient           | Marks only own notification read                                                                        |

The transaction takes a fleet-wide advisory lock before the idempotency check and mutations, plus row locks on relevant resources. This deliberately serializes writes for a single small fleet, including competing dispatch, maintenance, policy and account actions. The unique current-assignment/open-shift indexes provide extra guarantees. It is a clear correctness choice, not a high-throughput multi-tenant design. Before scaling, design one deterministic per-resource lock order across **all** interacting workflows and run actual multi-connection stress tests.

Request IDs are unique per actor. Reusing an ID with the same action and payload returns the previous committed result; different input with the same ID is rejected. Errors roll back the whole operation. Audit and retry records commit with the operation. An ambiguous network error must be retried with the same request ID. Retain the idempotency ledger unless a reviewed retention policy defines a safe retry horizon; it is not periodically cleared by the app.

## Status and eligibility rules

- Truck base availability: Available or Out of Service. On Delivery and Under Maintenance are derived from operational records. Archive is separate.
- Dispatch: Scheduled → On the Way → Delivered. Legacy Not Yet Delivered is only accepted for a previously departed On the Way trip; it cannot skip departure. Cancelled is admin-only and requires a reason. Delivered/Cancelled are terminal. Repeat transitions are rejected unless they are the same idempotent retry. Known document expiries are rechecked at departure; missing dates remain review warnings.
- Intervals are half-open: `existing_start < proposed_end AND existing_end > proposed_start`. End exactly equal to another start does not overlap.
- `private.dispatch_interval_conflict` is shared by reservation writes and both eligibility readers. Missed, unstarted schedules only reserve their original intervals. Ongoing trips reserve through their planned end or at least the current minute when overdue; later non-overlapping reservations remain possible. Starting a selected schedule requires its start to have arrived, its planned end not to have passed, and no other ongoing trip for that truck/driver. Actual departure also rechecks coding, maintenance, and remaining-window conflicts.
- Active maintenance reservation overlaps block dispatch. An overdue unfinished service remains blocking. Creating conflicting maintenance never silently cancels a dispatch.
- Services: Scheduled → In Progress → Completed, or explicit Cancelled. A completed/cancelled service cannot be edited through the normal flow. Completion updates last maintenance and the supplied next-maintenance date.
- Reports: Open (with assessment metadata when reviewed) → Scheduled → Resolved. Explicit resolution requires action notes. Service completion resolves linked reports; cancelling a linked service restores Open. Legacy unscheduled Reviewed rows are reopened by the correction migration.
- Truck maintenance labels compare next-maintenance date to today's Manila date and the company threshold. A missing date is Not scheduled, not Up to date.

## Configurable coding

The last numeric character of a plate is evaluated. Weekdays use PostgreSQL 0=Sunday through 6=Saturday. Rules are area-specific, active/inactive, and contain digit strings plus local start/end times. A window whose end is earlier than start crosses midnight; the previous day's rules are evaluated too. All matching restrictions combine: **any** intersecting rule blocks the interval.

An active area uses either `rules` or an explicit `unrestricted` policy. A rules-based area needs at least one active rule; outside those configured windows, travel is Allowed. Missing/inactive areas or no active rules return Policy not configured and block dispatch. Equal rule start/end times are invalid; use two explicit rules for a full-day restriction rather than guessing an interpretation. Maximum planned dispatch length is 31 days.

`private.coding_check` is reused by views, read-only eligibility and protected writes. `public.truck_eligibility` respects RLS and reports both coding and operational state. An “Allowed” coding result alone is not proof of truck/driver availability.

## Time and metrics

Instants are `timestamptz`. UI datetime-local fields are explicitly converted from Asia/Manila (+08:00) to UTC. Attendance local date identifies the start day for record browsing; report hours clip completed sessions to the selected interval. Drivers cannot set timestamps. Authorized admin corrections preserve original values, actor and reason, reject stale/overlapping/future intervals, and notify the driver.

- Total Trucks: nonarchived trucks.
- Active Dispatches: statuses other than Delivered/Cancelled, including future Scheduled trips.
- Maintenance Alerts: nonarchived trucks with next-maintenance dates Due Soon/Overdue.
- Weekly operations: noncancelled dispatches scheduled in the last seven Manila calendar days; driver results obey driver RLS.
- Reports: labelled scheduled-trip cohorts use scheduled departure dates; separate completed/cancelled-in-period metrics use actual closure time. Repairs/cost use actual completion, attendance clips completed intervals to the range, and availability is a current snapshot. Deliveries CSV uses completion dates; Attendance CSV exposes clipped hours with original session endpoints.
- Completion rate excludes cancelled trips from its denominator. On-time rate compares delivered completion time to planned end. Zero denominators show an em dash.

Aggregates run in PostgreSQL through invoker RPCs. Reports allow a bounded 367-day inclusive range. Record CSV exports use `export_snapshot`, one bounded statement snapshot with an explicit 50,000-row limit. Internal roster loading uses deterministic paginated queries with change/duplicate detection. The driver queries its current assignment directly. Driver history/notifications are paginated; truck choices render 20 matches plus a retained selection and support search. Dashboard monitoring lists remain labelled previews. Use `npm run profile:workflows` for the reproducible synthetic 2,000-truck baseline; hosted concurrency testing is still required before changing the fleet lock.

## Storage and orphan cleanup

`maintenance-images` is private, limited to 5 MB per object and JPEG/PNG/WebP. Paths are `<auth-user-id>/<random-uuid>.<extension>`. Upload policy requires an active assigned driver and their own folder. Read/download policy permits the owner or active administrator. The app uses signed URLs with 60-second lifetimes. Existing signed URLs remain valid until expiry even after account deactivation; keep this short lifetime in mind.

Uploads are immutable: no UPDATE policy and `upsert=false`. A delete policy allows only unlinked objects, so report evidence is retained. A report's vehicle is resolved server-side and remains associated with that truck after reassignment. During an uncertain submit response, the UI retains the uploaded path and request ID for a safe retry. Abandoned/network-interrupted uploads may leave unlinked objects.

To review objects older than seven days, set these process environment values using your secure local credential process: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `CT_ADMIN_EMAIL`, `CT_ADMIN_PASSWORD`. Run:

```powershell
node scripts/cleanup-uploads.mjs
```

If the administrator has enabled MFA, enter a current code from their enrolled authenticator when prompted. This is a dry run. Review its object paths. Cleanup must take place in a controlled maintenance window with report submissions paused: a linked-image policy is not a complete concurrent upload/link/delete protocol. Set `CT_STORAGE_MAINTENANCE_WINDOW=yes` only after that operational precondition is satisfied. Only then run:

```powershell
node scripts/cleanup-uploads.mjs --delete
```

The script signs in as an administrator user, **not** service_role, so the linked-image delete policy remains in force. Clear password environment variables after use; never commit a credential file. The cleanup utility was source-checked but not executed against hosted Storage during preparation.

## Realtime and operational limits

The migration adds selected application tables to `supabase_realtime`. Subscribers use their authenticated session; SELECT RLS filters delivery. No public broadcast channels are used. The client subscribes, reconciles on subscription/reconnection, debounces changes and refetches aggregates. Visible tabs also reconcile every 30 seconds; requests do not overlap. Page exit removes channels/listeners. Failed refreshes display stale/retry feedback instead of claiming a live success.

A notification channel and bounded polling update unread messages. Each inbox page fetches up to 10 notifications and displays their range within the current result set, such as `1–10 of 59`. The bell uses an independent full-history unread count. Previous/Next and Unread only make older records reachable. Realtime events received during a request queue another refresh; stale responses cannot replace newer results. Expanded context/focus survive reconciliation. Offline/last-synced feedback distinguishes stale data; back/forward restoration reconnects operational subscriptions.

Historical dispatch/report/service views use minimal vehicle identity snapshots when the reader no longer has access to the current truck. New records capture code, plate and type; existing records were backfilled from the vehicle identity available at migration time, which cannot reconstruct earlier unrecorded plate/name changes. Former drivers cannot read the truck's later mutable details or unrelated maintenance. Operational audit triggers use a field allowlist and never copy passwords, tokens or unrestricted request payloads.

Apply `20261031010000_notification_context.sql` before deploying the updated frontend. Notifications now store `body`, `background_context`, `tidbit` and `type` (`info`, `warning`, `success`) alongside the existing title, creation timestamp and record link. `private.notify` captures dispatch routes, driver/truck details, report reasons, service context and status/priority metadata in the same transaction as the event. These are event-time snapshots; older rows keep empty context instead of receiving a fabricated backstory. The client maps snake_case database fields to the JSDoc-typed `Notification` model in `src/js/utils/notifications.js`; `jsconfig.json` enables strict checking of modules marked `@ts-check`. Notification preferences and recipient RLS still apply.

Profile polling discovers deactivation; the database/Edge checks already enforce it immediately on protected requests. Administrators can permanently delete archived drivers through `manage-driver` only when they have no operational history. The admin-only `check_driver_deletion` RPC checks eligibility before the server calls Auth's `admin.deleteUser`. A `before delete` Auth trigger repeats the checks under the shared command lock and removes the driver, profile, notifications, preferences and private request/rate-limit rows within the same transaction. Audit events are retained with a null actor after that actor's account is deleted, and a `driver_delete` event records the deleted ID. Drivers with operational history must remain archived; their foreign-key links remain restrictive.

The route proxy allows only fixed ORS endpoints, validates Philippines coordinates, verifies active users and uses a database limit of 20 calls per user per minute. It is a planning integration, not vehicle telemetry. Provider limits/road restrictions still apply.
