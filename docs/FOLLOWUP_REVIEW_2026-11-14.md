# Follow-up system and workflow review

Date: November 14, 2026. Conducted against the corrected implementation and migrated database, with the original 19 findings tracked in [CHANGE_AUDIT_2026-11-14.md](CHANGE_AUDIT_2026-11-14.md).

## Assessment

The reproduced permission, maintenance handoff, coordinate, attendance-recovery, transition, money, date-boundary and duplicate-submission defects have regression coverage. The corrected workflows now connect the affected records and expose an explicit next action. This is implementation evidence, not a claim that every device, hosted provider or business policy has passed acceptance.

The highest remaining priority is approved browser/staging verification and operational ownership. A build or DOM test cannot establish that a driver can safely use the actual phone layout, that hosted email arrives, or that multiple real sessions reconcile correctly.

## Workflow review after correction

| Workflow | Corrected path reviewed | Remaining verification or decision |
| --- | --- | --- |
| Driver report → assessment → service | Open inbox retains assessed unscheduled work; scheduling removes it; cancellation reopens it; completion resolves it | Walk through shared filters, mobile dialogs, photo view and exact next actions in browser |
| Request cancellation → admin decision → driver | Exact request identity, required decision note, explicit maintenance vehicle assessment, affected-trip review and persistent history | Verify two signed-in sessions, mobile banner size, dismissal, unread counts and stale views |
| Assignment → dispatch → departure → delivery | Current assignment, interval/coding/document guards, recorded departure, safe terminal transitions, contextual success | Test real concurrent edits, wrong/expired sessions, provider timeout and background/resume |
| Forgotten check-out → correction | Required explanation, original-value comparison, overlap/future validation, retained audit and driver notice | Determine actual times for the two live exceptions; exercise two-tab stale correction rejection |
| Report → CSV | Labelled scheduled cohorts plus actual completion events; Manila clipping; statement-snapshot rows and centavos | Compare actual downloaded files to visible ranges around midnight/month-end |
| Driver history | Searchable trips and requests with exact-record summaries and safe historical vehicle identities | Keyboard/touch paging and focus return while new notifications arrive |
| Network interruption → recovery | Explicit stale/offline state, read-only refresh recovery, stable mutation key/upload path, scoped report drafts | Real Firefox/mobile lifecycle, failed uploads, reload and logout/account-switch behavior |

## Items still requiring verification

### 0. Frontend publication remains pending

Code commit `8d5c783` is pushed to `beebum` and passed GitHub CI. The live frontend still serves the previous bundles. `main` contains separate login/editor work; integration was declined and no change to `main` was made. Database/Edge updates are deployed, so the revised frontend needs an approved publication to expose all corresponding controls. In particular, older production cancellation controls may lack newly required inputs.

Browser acceptance of the revised features should use a local preview of `beebum`, or the new production version after an approved publication. Inspecting the old live frontend cannot verify these new features.

### 1. Browser acceptance — approval required

No browser session has been opened for this task. Request approval before beginning. Start with read-only inspection of the revised local preview (or an approved updated publication) in an available connected browser, then use a separate staging/test account for submissions. Do not approve/cancel real deliveries or correct company shifts as test fixtures.

Test at approximately 360/390, 768 and 1440 pixels, plus 200% zoom:

- Navigation icon spacing, text clipping, visible counts, touch targets and whole-page overflow.
- Card queue advancement, stable Delivery labels, large queues, list search and active-trip priority.
- Request form, maintenance handoff, vehicle assessment, decision notification, exact historical request and return to current work.
- Keyboard Tab/Shift+Tab, Escape, outside click, focus return and nested photo/audit dialogs.
- Screen reader status/error announcements and reduced-motion behavior.
- Applied report range and CSV selection after a failed refresh.
- Map provider stall while status controls remain usable.
- Offline → reconnect, tab background/resume, browser Back/Forward and an interrupted save/photo upload.
- Report draft restore/discard, replacement photo, changed truck assignment, logout and switching accounts.

DOM tests cover several of these mechanics; native dialog, layout, browser storage and assistive-technology outcomes remain unverified. The user's Firefox environment needs an accessible supported session before the agent can inspect it.

### 2. Hosted multi-session regression

Local PostgreSQL tests validate roles, invariants and atomic rollback, but do not simulate separate database connections or Auth/Storage services. Use an isolated project with both roles to test two departures, approval versus withdrawal/completion, overlapping dispatches, maintenance versus departure, document edit versus departure, and competing attendance corrections. Confirm errors are actionable and the second session refreshes correctly.

The fleet-wide write lock remains a correctness safeguard. Local 2,000-truck measurements justify a baseline, not a claim of production throughput. Measure hosted p50/p95 latency and lock waits before deciding whether per-resource locks are necessary.

### 3. Recovery, SMTP and account lifecycle

The synthetic local restore passed and the encrypted logical snapshot was verified. Still required: a hosted recovery-project restore, actual private-image byte transfer/checksum, original Auth identities/credentials, migration history/sequences, deployed secrets/configuration, SMTP delivery and recovery redirects. Docker/Podman is unavailable for a standard pg_dump here. The Windows DPAPI snapshot is bound to this user/machine; arrange company-owned portable backups and recovery ownership.

Verify invitation/temporary-password delivery and password recovery with real test inboxes. Provider quota/plan checks and alert routing require access to the provider accounts. No email delivery or backup schedule was invented or marked verified.

### 4. Existing operational exceptions

The post-migration read-only check still found two missed schedules and two shifts open over 24 hours. These require actual company decisions, not automatic data repair. Review the relevant rows in Needs Attention; confirm real check-out times, reschedule/cancel with a reason, and inspect the resulting driver feedback/audit entry.

### 5. Legacy schema ownership

The unversioned admin_id relation is preserved with no browser grants and RLS enabled. Determine who created it, what consumes it and its retention needs before deciding to version or remove it. Quarantine addresses exposure; it does not establish its business purpose.

### 6. Storage housekeeping

Interrupted uploads now reuse/reconcile their path, and report drafts retain confirmed uploads. Deliberately abandoned/replaced evidence can still produce unlinked objects. The existing cleanup utility is read-only by default and requires explicit maintenance-window confirmation before deletion. Hosted cleanup was not run.

For continuous cleanup without pausing submissions, design and test a coordinated upload/link/delete protocol. A “not currently linked” scan alone is not a complete concurrent-deletion guarantee. Retain linked evidence and never use a privileged deletion script to bypass the policy.

## Product policies to settle

These are consequential choices, not rules inferred by the implementation:

| Decision | Current behavior | Possible next improvement |
| --- | --- | --- |
| Missing document dates | Flag for review; known expiry blocks booking/departure | Make required documents a hard readiness gate after the company defines which fields/evidence are mandatory |
| Attendance before departure | Existing attendance rule preserved; no new mandatory check-in gate | Require an active shift only if that matches real operations |
| Driver access to service finance/notes | Row scope is restricted; current-driver/own-linked-service fields retain existing visibility | Separate driver-facing service information from admin-only financial/internal fields if required |
| Correction explanation visibility | Admin audit retains the full reason and originals; driver gets a correction notice and updated record | Add a read-own correction timeline if drivers need full self-service explanation/dispute acknowledgment |
| Critical notification preferences | Dispatch preferences continue to govern related notifications; request history remains accessible | Decide whether cancellation/vehicle-hold decisions must always appear regardless of routine-update preferences |
| Expiry reminders outside portal | Readiness/Needs Attention computes due states when loaded/refreshed; edits notify affected drivers | Add scheduled reminders/escalation only if somebody must be alerted while nobody is using the portal |
| Audit coverage and retention | Operational field allowlist preserves state, timing, assignment, expiry and cost changes; every free-text/contact edit is not fully versioned | Define required text-field history and retention before expanding audit data or deleting long-lived audit/idempotency records |

## Additional workflow opportunities

1. **Updated repair completion estimates:** the date-based maintenance form does not independently extend an ongoing repair's planned end. Actual work remains protected until closed. If multi-day repair planning matters, add an explicit planned end and actual-start history instead of moving an ongoing start into the future.
2. **Structured delay/failed-attempt outcomes:** current milestones represent departure, delivery and cancellation. Define whether unsuccessful attempts, partial delivery or multiple stops occur before adding statuses and proof requirements.
3. **Proof of delivery:** recipient/photo/signature requirements need a business policy, privacy/retention rules and a complete driver/admin review path.
4. **Mileage-based service:** current due-date model can be extended with verified odometer readings and service intervals if the company needs usage-based maintenance.
5. **More operational roles:** dispatcher/mechanic permissions could narrow the current administrator role when the team grows; this requires an explicit permission matrix.
6. **Across-device drafts:** current report drafts are intentionally session-local and expire after one day. Persistent server drafts or an offline outbox need conflict, identity, acknowledgment and retention design.
7. **Heatmap range choice:** Sunday-first is complete. A clearly labelled calendar-week mode could complement the rolling last-seven-days view, whose weekday columns can wrap dates on days other than Saturday.

Messaging remains on hold. Live GPS and route-access certification remain separate integrations; the existing map is a disclosed planning estimate.

## Recommended next sequence

Obtain approval for browser verification, inspect both roles read-only, then run full workflow submissions in an isolated test environment. Resolve the existing exceptions using real evidence. Complete hosted recovery/email/concurrency acceptance and settle the policy decisions above before expanding the business modules.

The remaining items are recorded openly. None has been relabelled as passing because automated checks succeeded.
