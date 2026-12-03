# CentriTruck interface guide

Updated November 14, 2026. This guide covers the Administrator and Driver portals, delivery/cancellation decisions, queued trips, maintenance assessment, recovery, attendance corrections, and history.

## 1. Getting around

CentriTruck retains its existing pages and dark/gold branding. Its task icons, rounded action buttons, and larger tap targets make common actions easier to find.

Desktop uses wider tables and side-by-side cards. Mobile stacks the same content and provides compact navigation icons. The pages, account permissions, and underlying workflows stay the same. Tap an icon to open its page; expandable rows work by click or tap, without requiring hover.

- Use the navigation bar to change pages. The selected page is highlighted.
- Use the search icon in the header to find a page available to your role.
- Use the bell to open your notifications. Expand a notification for context and open its linked record when available.
- Open your account menu to switch appearance or sign out. Drivers can also contact the owner when a company phone number is configured.
- Gold buttons identify primary actions. A disabled button means an action is unavailable in the current state.
- Expand rows with a chevron or a summary to see more details. Use Tab and Enter or Space when navigating with a keyboard.
- Tables may scroll sideways on small screens. Where sorting arrows are shown, select a column heading to change the order.
- Dates and operational times use Asia/Manila.

## 2. Signing in and account access

1. Open the shared login page.
2. Enter your account email and password.
3. Use the eye button to show or hide your password if needed.
4. Select the sign-in button. Your account role determines which portal opens.
5. If you have forgotten your password, use Forgot Password and complete the email recovery flow.

Drivers cannot switch themselves to Administrator. An inactive or archived account cannot perform fleet actions. Ask the administrator for account, license, or truck-assignment corrections.

## 3. Driver: a normal working day

1. Open Dashboard and check your assigned truck, coding result, and current trip.
2. Select Time In when you begin your shift, then confirm.
3. Open Delivery Status. Check the dispatch ID, route, and schedule before updating anything.
4. When you actually depart, choose On Route and confirm the update.
5. When the delivery is complete, choose Delivered, take or upload a proof photo, and confirm.
6. Review your next scheduled trip. A future assignment does not start automatically.
7. Report any truck problem through Maintenance, attaching a photo.
8. Select Time Out when your shift ends, then confirm.

## 4. Driver Dashboard

### On Delivery

This card shows the current assignment and a milestone line:

**Scheduled -> On Route -> Delivered**

- Scheduled means the assignment exists and departure has not been recorded.
- On Route means departure was confirmed and the trip remains open.
- Delivered means completion was confirmed.

Completed milestones have checkmarks. The current stage is highlighted. Recorded timestamps appear below their milestones. The line represents status milestones, not distance travelled or GPS progress.

Select Update Delivery Status to open the page for confirming milestones. Expand Upcoming trips to review additional scheduled assignments. An ongoing trip takes precedence over earlier scheduled records when choosing the current assignment.

When there are no open assignments, the card displays a centered empty state. After a trip closes, the dashboard can show the next scheduled assignment; the completed trip remains in recorded history.

### Attendance

Time In opens a shift. Time Out closes it. Both require confirmation. A running shift and the latest attendance record appear in the compact attendance card. Select View All for the full attendance page.

You cannot open a second shift while one is already active or time out without an active shift. The active duration is calculated as of the last server refresh.

### Assigned Truck

The combined card shows the vehicle, truck ID, plate number, operating status, and Coding Now result. View Details opens My Truck.

Coding Now is an evaluation for the displayed area and time. A new dispatch is checked against its entire planned interval, so a current Allowed result does not guarantee every future trip is allowed.

### Activity by Time

The heatmap shows your recorded time driving and delivering in the current week, Sunday through Saturday. All seven dates update together when the dashboard refreshes after midnight on Sunday in Manila. Each row is a four-hour window.

| Tile | Recorded time in its four-hour window |
| --- | --- |
| Unlit | Zero |
| Level 1 | More than zero, up to one hour |
| Level 2 | More than one, up to two hours |
| Level 3 | More than two, up to three hours |
| Brightest | More than three, up to four hours |

Hover, tap, or focus a tile to see the duration and percentage of that window. Arrow keys move between tiles. Time runs from actual departure to closure, including delivery stops. Open trips count through the last refresh. This is recorded trip time, not engine telemetry or GPS driving time.

### Trip Report

The line graph counts completed trips by their completion date. Use:

- Week: the last seven days, including today.
- Month: the last thirty days, including today.
- Year: the last twelve calendar months through today, grouped by month.
- Custom: select From and To, then Apply. Both dates are included. Longer ranges group by month.

Future dates are unavailable. A single date can be inspected by choosing the same From and To date. There is no separate Day preset. Open View chart data for exact numbers. Failed filter requests retain the last successfully loaded chart and provide Retry.

## 5. Driver: Delivery Status and multiple assignments

### Confirming a milestone

1. Use the delivery cards, Next/Previous, or View all deliveries to choose the assigned trip. Check the dispatch ID, route, and Update Status context.
2. Choose On Route when departure actually occurs. The option is unavailable before the scheduled start or if the trip is already on route.
3. Select Confirm Status Update and approve the confirmation dialog.
4. At completion, choose Delivered and submit. Select Take photo or Choose from gallery, check the preview, then select Confirm delivery. If saving fails, retry with the selected photo.
5. Check the milestone line and recorded history for the saved update.

Arrival on the route map never completes a delivery automatically. Driver confirmation is required. A completed trip cannot be reopened with the normal status controls. Cancellation remains an administrator action and is preserved separately in history.

An older delivery exception can appear as On Route with an explanatory note. It remains open until completed or cancelled.

### Inspecting queued trips

Use Next/Previous or swipe left to cycle the delivery stack. The front card moves to the back and the following cards advance. Delivery labels and the outstanding count identify the queue. Expand View all deliveries to search and select a specific trip. Details, map, milestone history, and confirmation form follow that selection.

You can start a selected scheduled trip once its departure time has arrived and before its planned end, provided no other trip is On Route and the truck passes the server's coding, maintenance, and conflict checks. Selecting a future trip lets you inspect it; On Route remains disabled until its scheduled time. An expired scheduled window must be rescheduled by an administrator.

Select Return to active / next trip to return to the ongoing assignment or next unexpired schedule. After recording Delivered, a green confirmation names the completed delivery and the page advances to your remaining work. Use Trip & Request History to inspect older completed or cancelled trips.

Several non-overlapping trips may be scheduled for one truck. A missed, unstarted schedule does not lock all later bookings; its record stays available for administrator review. A genuinely ongoing trip must be completed or cancelled before another trip can start. Selecting a different schedule never silently completes, cancels, or changes the earlier one.

### Route Map and recorded history

The route map displays a planned road route when coordinates and routing services are available. It is not live location tracking. The recorded update history shows server timestamps in Manila time.

### Requesting cancellation

Select Request Cancellation for the displayed delivery, choose a reason, and explain the problem. For maintenance/vehicle issues, link your existing unresolved report for that truck or continue to the Maintenance form to submit a report/photo and request together. Other reasons use the cancellation form directly.

A request is pending until the administrator decides. You may withdraw a pending request; withdrawal does not cancel the delivery. Pending review blocks departure, while an already-running trip can still be completed when appropriate. Approval confirms that the named delivery is cancelled. Decline leaves it open and includes an admin note. Maintenance-related approval also states whether the truck is unavailable or assessed safe to remain available. Follow those vehicle instructions.

Trip & Request History lets you filter trips by status, date and search, and browse cancellation decisions separately. Notifications open the exact request, including its outcome and admin note. Closing a historical summary returns to your current page without changing the active trip controls.

## 6. Driver: My Truck and Attendance

My Truck contains your assigned vehicle, detailed vehicle information, current coding evaluation, and maintenance notices. Assignment and vehicle changes are managed by the administrator.

Attendance contains your time-in/time-out controls and a paginated history with dates, times, durations, and statuses. Use the dashboard controls or this page; both operate on the same shift record.

## 7. Driver: reporting maintenance

1. Open Maintenance and confirm the truck displayed in the report form.
2. Choose the problem category.
3. Enter a useful description and your location or route.
4. Attach a JPG, PNG, or WebP photo up to 20 MB. The app compresses it before uploading to meet the 5 MB storage limit.
5. Check the image preview and select Submit Maintenance Report.
6. Wait for the upload and save to complete. Read any error before retrying.

A photo is required for every new report. Both the form and server enforce this requirement. You cannot report without an assigned truck.

The driver does not set the final priority. The system provides an initial suggestion and the administrator reviews it. Until that review, history shows Needs review alongside the suggestion. After assessment, the confirmed priority is displayed.

Current initial suggestions are High for Brakes, Engine, Tires, and Transmission; Low for Lights; and Medium for Cooling System and Other. These are triage suggestions, not a final assessment or permission to continue operating. The administrator may select a different priority after reviewing the evidence.

Submitted Reports History shows your truck, issue, status, priority assessment, submission time, and photo access. Existing historical reports without photos remain available.

Unsubmitted report text and an uploaded photo reference can be restored from a draft in the same browser session. Choose Restore draft or Discard draft explicitly. Drafts expire after one day and clear on successful submission/sign-out. If the photo was not uploaded successfully, attach it again. A draft is not a submitted report, and status changes are never silently queued offline.

## 8. Administrator: initial setup

Complete these steps before dispatching:

1. In Settings, enter company information and the owner/contact details.
2. Configure coding areas, weekly rules, and the default coding area.
3. Create truck records with their actual plate, details, and operating availability.
4. Create driver accounts and enter their contact and license details.
5. Assign each driver to the appropriate truck.
6. Create dispatches using the assigned driver/truck combination and a valid planned interval.

Missing coding configuration, an unavailable truck, an inactive or ineligible driver, an assignment mismatch, or a schedule conflict can block a dispatch. Read the specific error and correct the underlying record.

## 9. Administrator Dashboard

The dashboard contains fleet totals, Trip Report, delivery and attendance monitoring, maintenance queues, recent dispatches, truck information, and Activity by Time. Quick Actions opens the existing creation and reporting pages.

Needs Attention gathers missed departures, long-open shifts, unscheduled reports, pending cancellation requests, overdue maintenance, blocked scheduled trips and document-date reviews. Use each row's action to open the relevant correction/review form. A flagged record is preserved until an administrator resolves it; the system does not guess check-out times or silently cancel missed trips.

Trip Report uses the same completion-date definitions and period filters described in section 4.

For Activity by Time, choose All drivers or a specific driver. A selected driver uses the four-hour time scale described above. All drivers shows combined driver-hours; simultaneous trips by different drivers count separately, so a tile can exceed four hours. Its legend and readout describe combined time rather than an individual driver's percentage. The selected driver persists during live refreshes.

## 10. Administrator: Dispatch

### Metrics and filters

Scheduled Trips counts open scheduled dispatch records, not distinct trucks. On Route counts trips with recorded departure/on-route status. Available and Coding Restricted Now describe fleet availability and current coding.

The schedule's filters are inside the records card. Search by route, dispatch ID, plate, truck, or driver; optionally choose a date, truck, and status. Reset clears the filters. Metrics describe their overall populations and do not become filtered table totals.

Dispatch Schedule contains open trips. Trip History contains delivered/cancelled trips. Choose the appropriate tab before applying a terminal status filter. Select View proof photo on a delivered trip to see its saved photo when available.

### Creating a dispatch

1. Select New Dispatch.
2. Choose the coding area and departure in Manila time. Choose a duration or enter Planned End directly.
3. Select an eligible truck. The driver follows its current assignment.
4. Enter the pickup, destination, client/delivery information, and optional notes.
5. Type in Pickup Location and Delivery Location, then choose a suggestion to fill the address and route coordinates. You can also type an address manually and enter its coordinates under **Route coordinates**.
6. Save the dispatch. Its initial stage is Scheduled.

Coding checks cover the complete planned interval. The server also checks truck/driver availability, maintenance, licenses, assignments, and interval conflicts. You may schedule more than one trip for a truck when intervals do not overlap. Touching endpoints are allowed: an 8–10 AM reservation and a 10 AM–12 PM reservation can coexist. Include any turnaround time needed when planning the intervals.

After choosing a truck, Existing schedules lists its other open bookings and marks overlaps with the new start/planned end. Missed, unstarted windows do not permanently lock the truck. A truck currently On Route can still be reserved for a later available interval; the driver cannot start that later trip until the ongoing one is closed.

Only scheduled dispatches expose Edit. Explain rescheduling or assignment changes in the required reason field. Use Cancel and provide a reason when an assignment must close; its history is retained. Delivered is recorded through the driver workflow. Known licence/registration expiry is checked at booking and departure; missing document dates are flagged for review.

### Route display

Choose a dispatch in the route controls and select Show Route, or use Show Route on a records row. The map displays the chosen planned route and its context.

## 11. Administrator: maintenance review and service

1. Open Maintenance. Driver Reports and Alerts appear above Schedule/Maintenance History, under one shared filter strip.
2. Use the Truck filter to focus on a vehicle, or keep All trucks.
3. Open Review. Read the report, view its photo, and inspect the suggested priority.
4. Choose the confirmed priority, record Action Taken, and choose Assessment recorded · keep Open or Resolved. Assessed unscheduled issues stay in the Open inbox until scheduled or explicitly resolved.
5. For work requiring a service, select Schedule and complete the service details.

Priority can be confirmed or adjusted during service scheduling as well. The suggested priority remains available as context. Drivers cannot override the administrator's assessment.

Scheduling a linked report moves it out of the pending-report queue. Cancelling its service returns the report for action. Completing the service resolves the linked report. An active linked service must be completed before its report can be independently closed.

### Service actions

Choose the truck, service type, date, priority, mechanic, cost, and notes. The scheduled date reserves a full Manila calendar day for new or rescheduled services. Existing legacy intervals retain their recorded times when only their details/status are edited on the same date.

Use In Progress when work begins and Complete when it finishes. Enter a new next maintenance date to replace the truck’s current date. Leave the field blank to keep the current date. Cancel preserves the service record. Closed service controls are disabled.

Future maintenance cannot be started before its scheduled start; reschedule it first if work must begin earlier. Cancelling a linked service restores its report to Open. Starting or cancelling maintenance never silently cancels affected deliveries.

## 12. Several trucks break down at once

Fleet Attention groups trucks with unresolved reports, out-of-service availability, or current maintenance. Expand each truck to inspect its issues, assessment status, and open-trip count.

1. Review the evidence for each affected truck.
2. Select Mark unavailable and confirm for a truck that must be taken out of service. New dispatches/departures will be blocked.
3. Select Review affected trips. Dispatch opens with that truck selected in its filter.
4. Explicitly edit/reschedule scheduled trips or cancel assignments as needed. A breakdown does not silently cancel or transfer trips.
5. Review the maintenance priorities and schedule the work in the required order.
6. Complete the services and resolve outstanding reports.
7. If the truck was manually marked Out of Service, select Return to service after assessment and confirm. In-progress maintenance must be completed first.

Each truck is handled separately, so several breakdowns remain visible together. Marking one truck unavailable does not change another truck's status. A report requiring review does not automatically declare a truck repaired or unavailable.

Dispatch/maintenance conflicts must be resolved explicitly. Do not assume a service will automatically move an existing trip to another vehicle or driver.

## 13. Trucks, assignments, and permanent history

Open Trucks and use its action icons to view, edit, assign, or archive a truck. Icons have accessible names and desktop tooltips.

View opens three sections:

- Overview: vehicle details and current status.
- Assignment History: previous driver assignments and their dates.
- Maintenance History: reports and services attached to that truck.

Expand a maintenance item to see the issue, reporting driver, assessment, photo, service status, mechanic, cost, completion date, and action taken when recorded. A report and its linked services appear together. Standalone services also appear. History stays with the truck when its assigned driver changes.

Maintenance also has a fleet-wide history and a Truck filter. Archived vehicles retain operational records. Permanent deletion is restricted when history exists.

## 14. Predefining the coding schedule

Open Settings -> Coding Schedule. First create/select the appropriate active coding area.

For a whole week:

1. Expand Set up a predefined weekly schedule.
2. Choose the area.
3. Review the plate endings for every weekday, including weekends. Blank weekdays have no restrictions in this setup.
4. Set the first time window and, if needed, a complete second window. Remove both second-window times to use only one window.
5. Confirm that the entered digits and hours apply to that area.
6. Select Save Weekly Schedule and confirm replacement.

The displayed pattern is an editable setup template, not a universal traffic policy. Saving replaces that area's existing rules atomically. Invalid rules or a conflict with an open dispatch prevent the replacement from being committed.

Use Add Rule and the individual rule list for exceptions or further changes. Choose the default area for Coding Now and save it. Dispatches evaluate their own selected area and complete interval. Once configured, the server evaluates plate endings automatically; the driver does not calculate or edit coding eligibility.

## 15. Driver accounts, attendance monitoring, reports, and settings

Administrators manage driver accounts through Drivers/Settings, including account status, contact details, license information, and truck assignment. Drivers use their own credentials; roles are not chosen on the login page.

Attendance monitoring lists driver dates, time-in/out records, and durations. It uses the same attendance records shown to each driver.

Use Correct times to repair a verified attendance error. Enter Manila times and a reason; leave time out blank only for a shift that is still open. Future, reversed, overlapping or stale corrections are rejected. Original values, the admin actor and reason remain in Change history, and the driver receives a notification.

Reports provides range controls, operational summaries, charts, record selection, CSV export, and printing. Choose the report type and dates before exporting. Read each summary's definition; the dashboard Trip Report specifically counts completion dates.

Settings contains company/account information, coding configuration, driver management, notification preferences, and audit records. Use the audit filters to inspect recorded operational actions.

Use the account menu's My Profile, Password & Security, and Notification Preferences links for your personal settings. Notifications support Unread only and Previous/Next pages. The unread badge counts the full inbox. Click outside the notifications dialog or use Close/Escape to dismiss it.

Reports label scheduled-trip outcomes separately from deliveries completed in the selected period. Completed attendance hours are clipped to the selected Manila dates and exclude still-open shifts. Fleet availability is a current snapshot. Record exports use a consistent server snapshot; amounts preserve centavos.

Last synced indicates when operational information last refreshed. Offline/stale messages mean the displayed information may be old. If a save succeeds but refreshing fails, use Retry refresh; the already-saved change is retained. The map can load independently while essential delivery controls are usable.

## 16. Errors and common situations

| Situation | What to do |
| --- | --- |
| A delivery milestone is disabled | Verify the displayed trip, select Show current trip, and check the start time/current stage. |
| Departure is blocked | Ask the administrator to resolve coding, maintenance, unavailable-truck, or unfinished-trip conflicts. |
| A maintenance report cannot submit | Attach a JPG, PNG, or WebP photo up to 20 MB, complete the description, and check the truck assignment. If the compressed photo still exceeds 5 MB, choose a smaller image. |
| A report says Needs review | Its priority is still a system suggestion; an administrator must assess it. |
| A weekly coding save fails | Check the area, weekday digits, complete/different window times, and open dispatch conflicts. The old schedule remains if the transaction fails. |
| A truck cannot return to service | Complete its in-progress maintenance, then reassess and retry. |
| A chart fails after changing dates | The last working result remains. Read the error and select Retry. |
| A live update fails | Reconnect and use the displayed Retry action. Do not interpret an error as zero records. |
| A route is unavailable | Check the selected trip/coordinates or ask the administrator about routing configuration. Recorded milestones remain separate from map routing. |
| A photo cannot be opened | Retry while signed in to an authorized account. Maintenance photos use temporary private links. |

Confirm operational changes only when they actually happen. After saving, check the resulting status and timestamp before moving to the next task.
