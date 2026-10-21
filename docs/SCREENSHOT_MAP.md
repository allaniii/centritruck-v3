# Screenshot mapping and visual decisions

All 25 images were opened and inspected as labeled contact sheets, preserving the numbered source paths to distinguish duplicate basenames. Originals are in `docs/reference/`; they are excluded from the website build. They are references, not flattened functional screens.

The application uses the black sidebar, gold active navigation, white header/cards, gray canvas, compact tables, status badges and original page hierarchy. Arial/Helvetica is the documented system-font fallback because no licensed font files were supplied. A locally generated truck photograph replaces the login's decorative photo; interface text and controls remain HTML/CSS.

**Inspection is not pixel-diff verification.** The source references were reviewed, but actual browser rendering, screenshot comparison and mobile/device acceptance could not be run in this environment. These checks are explicitly pending in TESTING.md.

| Reference file           | Role / screen                                      | Implemented path and section                                                       |
| ------------------------ | -------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 01-Attendance.png        | Administrator attendance                           | `admin/attendance.html`, summary/filter/table                                      |
| 02-Dashboard1.png        | Administrator dashboard top                        | `admin/dashboard.html`, KPIs, truck card, weekly chart, recent dispatch/alerts     |
| 03-Dashboard2.png        | Administrator dashboard lower                      | `admin/dashboard.html`, attendance, delivery and maintenance queue                 |
| 04-Dispatch1.png         | Administrator dispatch schedule                    | `admin/dispatch.html`, summaries, map, schedule                                    |
| 05-Dispatch2.png         | Administrator trip history                         | `admin/dispatch.html`, Trip History tab and filters                                |
| 06-Dispatch3.png         | Add dispatch dialog                                | `admin/dispatch.html`, `dispatch-dialog`                                           |
| 07-Maintenance1.png      | Administrator maintenance schedule                 | `admin/maintenance.html`, Schedule tab                                             |
| 08-Maintenance2.png      | Administrator maintenance history                  | `admin/maintenance.html`, Maintenance History tab                                  |
| 09-Maintenance3.png      | Administrator maintenance alerts                   | `admin/maintenance.html`, Alerts tab                                               |
| 10-Maintenance4.png      | Administrator driver report queue                  | `admin/maintenance.html`, Driver Reports tab                                       |
| 11-Reports1.png          | Administrator reports top                          | `admin/reports.html`, operations/dispatch/maintenance summaries                    |
| 12-Reports2.png          | Administrator reports lower                        | `admin/reports.html`, repairs/category/delivery/cost charts and record export      |
| 13-Settings1.png         | Administrator account preferences                  | `admin/settings.html`, Account tab                                                 |
| 14-Settings2.png         | Driver provisioning                                | `admin/drivers.html`, Create Driver Account; Settings Driver Accounts links here   |
| 15-Settings3.png         | Coding rules                                       | `admin/settings.html`, Coding Schedule tab and area configuration                  |
| 16-Trucks.png            | Administrator fleet list                           | `admin/trucks.html`, filters, table and archived records selector                  |
| 17-Trucks2.png           | Add/edit truck dialog                              | `admin/trucks.html`, `truck-dialog`                                                |
| 18-Dashboard2.png        | Driver dashboard lower, distinct from #03          | `driver/dashboard.html`, attendance, weekly report and truck status                |
| 19-Delivery-Status.png   | Driver delivery update                             | `driver/delivery-status.html`, current delivery, coding, confirmation and timeline |
| 20-Driver_Attendance.png | Driver attendance                                  | `driver/attendance.html`, time in/out and history                                  |
| 21-Driver_Dashboard1.png | Driver dashboard top                               | `driver/dashboard.html`, driver/vehicle/coding/current delivery                    |
| 22-Maintenance1.png      | Driver maintenance report top, distinct from #07   | `driver/maintenance.html`, contact banner and report form                          |
| 23-Maintenance2.png      | Driver maintenance report lower, distinct from #08 | `driver/maintenance.html`, photo upload and report history                         |
| 24-My-Truck.png          | Driver assigned vehicle                            | `driver/my-truck.html`, assigned vehicle, coding and vehicle details               |
| 25-Login.png             | Login                                              | `login.html`, truck photo left and sign-in card right                              |

## Intentional differences

- Email replaces Username to use supported Supabase password login; no public username directory is exposed.
- A separate Drivers page consolidates account management. Settings links to the same implemented form instead of maintaining a duplicate provisioning form.
- Assignment is a separate atomic action after truck creation. This keeps truck details independent from assignment history and conflict checks.
- Dispatch adds planned end time, exact coordinate selection and honest route availability. Newly created trips start Scheduled; delivery status changes are recorded separately with history.
- The map is Leaflet/OpenStreetMap with OpenRouteService estimates rather than the screenshot's embedded map provider. It is not live GPS.
- Report values only use fields actually collected. There are no fabricated fuel-economy, percentage-change or savings figures. CSV is generated on demand; PDF is the browser's print-to-PDF flow, not a fake download button or server-generated report archive.
- Driver dashboard shortcuts open the dedicated confirmation screen rather than committing a delivery change on a single click.
- Today’s coding is explicitly “Coding Now,” includes evaluation context, and distinguishes unknown policy. The dispatch check covers the full planned interval.
- System metadata, account names, counts, contacts, plates and dates come from records. Screenshot sample values were not copied into production fixtures.
- All tables use visible pagination and scrollable regions. Mobile cards/forms stack rather than shrinking the desktop canvas.
- Desktop sidebar is 260 px at the reference scale, 220 px on smaller desktops, and a modal drawer below 801 px. This retains the reference hierarchy while adapting to phones.

## Image asset

`public/images/login-truck.png` was produced using the built-in image-generation tool for this project. Prompt: realistic red freight tractor-trailer approaching on an empty Philippine mountain highway at warm golden sunset; truck low in portrait frame, hazy hills, ochre sky, charcoal road; natural photography; no logos, text or UI. A dark CSS overlay and editable heading are applied separately. It does not depict a verified company vehicle or route.
