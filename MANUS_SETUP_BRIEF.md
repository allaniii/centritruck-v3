# Manus: CentriTruck setup and review brief

Read this file, then MANUS_REVIEW.md. Review the attached existing application and the running website. Produce an audit before changing code.

## Current setup
CentriTruck is a trucking fleet-management application with separate Administrator and Driver portals. This package represents the local beebum branch, prepared on 23 October 2026 (Asia/Manila).

- Frontend: 17 HTML pages, CSS, vanilla JavaScript modules. Vite 8.3.4 builds the static site. Node 24 LTS is the documented development environment.
- Backend: Supabase PostgreSQL, Auth, private Storage, Realtime, SQL/PLpgSQL business functions and row-level security.
- Supabase Edge Functions: manage-driver provisions driver accounts; route-proxy handles protected external location/routing requests.
- Visual libraries: Chart.js 4.5.1; Leaflet 1.9.4 with OpenStreetMap tiles; OpenRouteService for location search and route estimates.
- Deployment target: Netlify publishes dist/. Backend migrations, functions and service settings are deployed separately.
- Architecture constraint: preserve the current multi-page HTML/CSS/JavaScript setup and existing business workflows. No framework migration is requested.
- Operational time zone: Asia/Manila. Live updates use Realtime with a 30-second reconciliation fallback while the page is visible.
- Live GPS tracking and dimension/weight-based truck routing are not implemented.

## Runtime access: confirm at the beginning
The configured Vite port is 5173, and npm run dev binds to 127.0.0.1. The likely local address is http://127.0.0.1:5173/login.html, but no active server URL has been verified for this handoff. Use the exact URL printed by the owner's running server; do not assume a server is already running.

Use an authorized My Browser / Browser Operator session to access the owner's localhost. Your separate cloud browser will not automatically reach it. The owner can sign in to development Administrator and Driver accounts without putting credentials in this report.

Hosted Supabase connectivity, applied remote migrations, deployed Edge Functions, email recovery, realtime delivery and an active OpenRouteService key are unverified. Identify which integrations work before evaluating their UI. Label setup-related blocks separately from observed product defects. Do not request server secrets or production credentials, create cloud projects, or deploy anything.

Only placeholder environment templates are packaged. Source files alone cannot provide an authenticated working backend.

## Existing features and journeys
Administrator modules: dashboard; trucks and assignments; driver accounts; dispatch scheduling/history; coding rules; maintenance schedules/reports; attendance; reports with CSV/print; company/account settings.

Driver modules: dashboard; assigned truck; attendance time-in/out; delivery updates/history; maintenance reporting with private images.

Review these journeys in order, using development/test data:
1. Administrator selects an available truck with an assigned driver and creates a dispatch for a configured coding area and travel interval. Assess availability messages, coding restrictions, form clarity, route tools and confirmation feedback.
2. Driver checks the assigned truck and current delivery, records attendance and updates delivery status. Assess how clearly the next permitted action is communicated.
3. Driver submits a maintenance report with an optional image; administrator reviews it, schedules service and completes it. Assess status visibility and continuity between roles.
4. Administrator filters attendance and reports and exports CSV/prints. Assess labels, filter feedback, empty results and table usability.
5. Both roles navigate, use dialogs, recover from errors and reconnect after temporary network loss.

The application enforces assignment, scheduling and lifecycle rules. Do not recommend removing permission checks, overlap prevention or historical records to simplify the interface. Explain confusing rules through clearer presentation.

## Representative data
Data availability is unverified. Ideally inspect available and assigned trucks, active and completed dispatches, attendance history, and pending/scheduled/completed maintenance. Record unavailable states as untested. Identify data-changing actions and use only the test flows authorized by the owner; never operate on production data for this audit.

## Visual direction and devices
Preserve the established black-and-gold identity, light content background, cards, sidebar, tables and status badges. Use docs/reference/ and docs/SCREENSHOT_MAP.md as the visual baseline. Exact pixel matching versus accepted intentional differences has not been confirmed; identify deviations without treating every difference as a bug.

Prioritize phone usability for driver tasks and desktop usability for administrator tasks as a working review assumption, not a validated user-research finding. Review widths of 320, 360, 390, 768, 1024 and 1440 CSS pixels where supported. Record viewport and browser. Emulator checks do not establish actual-device coverage.

Check hierarchy, spacing, readability, navigation, form labels, validation, dialogs, filters, table overflow, chart/map sizing, loading/empty/error states, keyboard focus and touch targets. Separate basic accessibility observations from checks requiring assistive technology or human validation.

## Code and evidence map
- admin/, driver/, root HTML: page markup.
- src/js/pages/: page behavior.
- src/js/components/ and src/styles/: shared components and visual system.
- src/js/services/: backend interaction and refresh/upload flows.
- docs/TESTING.md: acceptance matrix; docs/EDITING_GUIDE.md: editing guide.
- supabase/migrations/: three current schema migrations; supabase/functions/: backend function source.

Local checks already passed at handoff: 19 unit/DOM tests, PGlite database integration, production build for 17 HTML pages, and source checks. These do not establish hosted service health, true hosted concurrency or browser/mobile acceptance. Some older docs still list seven tests and one migration; use current source for counts.

## Deliverable
First summarize the accessible environment, role coverage, working integrations and blocked checks. Then provide prioritized findings with:
- Severity: critical, high, medium or low.
- Observed defect versus design suggestion.
- Portal/page, browser and viewport.
- Reproduction steps, expected result and actual result.
- Screenshot evidence where available.
- Affected source file where identifiable; do not invent line numbers.
- A specific recommended fix and acceptance check.

Prioritize blocked tasks, then mobile usability and accessibility, then visual consistency. Clearly distinguish passed, failed, blocked and untested checks. End with the five most useful next improvements supported by the evidence.