# UI polish and animation setup

This update preserves the existing HTML/CSS/vanilla JavaScript + Vite application and Supabase workflows. It does not deploy the site or change the database.

## Run locally

Motion **14.8.0** is already installed and pinned in `package.json` and `package-lock.json`. After pulling this update on another computer, use:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the Local URL printed by Vite and sign in with an existing account. Your existing `.env.local` is retained.

For a project without the dependency, the installation command is `npm.cmd install motion@14.8.0 --save-exact`. Do not add React or use JSX examples in this application. The [official Motion JavaScript guide](https://motion.dev/docs/quick-start) describes the package; this project imports `animate` from `motion/mini` in `src/js/components/motion.js`.

CSS provides 200 ms hover/press/focus feedback. Motion provides page and dialog entrances. Chart.js animates chart updates. All three respect the operating system's reduced-motion preference. Headers, menus and dialogs use restrained translucency; record surfaces use opaque dark charcoal.

## Gold branding, appearance and analytics

Gold/orange replaces the previous purple treatment throughout controls, focus states, chart fills, route overlays and heatmaps. Deep slate and charcoal remain the Dark Mode surfaces; Light Mode uses white cards, pale gray backgrounds and darker text/status colors. The charcoal horizontal header and compact grids remain in both modes. `dark-theme.css` contains both appearance variants and is loaded after existing component/page styles, including authentication pages and dialogs. Existing Poppins typography, logo, data bindings and backend permissions are preserved.

Use **Settings → Appearance** to switch Dark Mode on/off. The account dropdown provides the same switch in both Admin and Driver portals. It updates immediately without reloading or resetting form values, metrics, chart filters or hidden series. The preference is saved in this browser under `centritruck.theme` and restored before styles paint on subsequent pages; other open tabs synchronize through storage events. This is a browser preference, not an account setting stored on the server. Blocked storage still permits switching for the current page and Settings accurately reports that it could not save the preference. The default remains Dark Mode.

Quick Search opens a keyboard-accessible dialog and filters only the current role's module destinations. Record search remains in each module. Dashboard Week/Month/Year controls now sit in the header and update the operations chart and Activity by Time heatmap together. Other pages retain their existing record/date filters.

Both analytics views use the same non-cancelled dispatch rows within the selected rolling range and existing Supabase row-level permissions. Heatmap cells aggregate scheduled starts by Manila weekday and four-hour interval; these are scheduled trips, not live vehicle movement. Hover, tap or focus exposes the exact count; arrow keys traverse cells. Empty datasets show zero, while failed or stale requests cannot replace a previously successful chart/heatmap. Existing route maps preserve geographic tile colors for readable road labels; their route overlays use the new palette.

Driver Update Status remains **On Route / Delivered**, preserving the earlier explicit two-choice requirement while the new brief's Delayed option is awaiting clarification. No database schema or lifecycle changes were made.

## Interaction changes

- Shared gold primary buttons, secondary/action button feedback, keyboard focus, muted disabled states, row highlighting and readable status badges.
- Navigation sits in a dark horizontal header with white active pills and smooth hover/press feedback. The dashboard uses the space previously occupied by the sidebar. Narrow screens place the same links in a horizontally scrollable row beneath the brand and account controls; all labels and destinations remain available.
- Drivers navigation opens the existing Driver Accounts tab in Settings. Account menus close on outside click, focus exit, selection or Escape.
- Attendance remains in the top navigation. Notifications and account actions remain in the header; driver Contact Owner and Sign Out are available in the account menu. Dashboard widget markup, chart logic, table data, brand color tokens and backend permissions are unchanged by the navigation update.
- The original three dashboard cards link to Trucks, Dispatch and Maintenance. Total Drivers opens Driver Accounts. Quick Actions uses the existing pages and forms; attendance remains within the existing role permissions.
- Week means seven Manila calendar days, Month means 30 days, and Year means 12 calendar-month buckets through today. Charts query actual non-cancelled dispatches through the signed-in user's existing permissions. Empty periods show zero, and failed requests show an error rather than fabricated data. Period labels identify the rolling range.
- Chart points support hover/touch tooltips and Left/Right/Home/End keys. Up/Down switches series. Legends are keyboard-operable buttons. Exact values are also available in the View chart data table.
- Fleet status is available in a disclosure beneath Truck Information. Its counts are current fleet counts, independent of the operations date period.
- Table header sorting uses raw values. Paginated tables sort in Supabase before pagination, preserving filters and returning to page one. Action columns are not sortable.
- The driver-facing On Route label retains the existing `On the Way` database value, keeping existing lifecycle rules intact.

## Compact dashboard layout

Both dashboards keep the existing horizontal navigation and use a centered content area up to 1560 px wide, with 16 px card gaps and compact card/table padding. The administrator's three metrics stay at the top. The operations chart, delivery monitoring, attendance and maintenance queue sit in the main column; Truck Information, Maintenance Alerts and Recent Dispatch sit in the narrower right column. The driver dashboard puts delivery, attendance controls and the trip chart in the main column, with driver/truck/coding information on the right.

Below 1100 px, the columns stack and secondary widgets use a two-column grid; below 640 px those secondary widgets stack individually. Existing table scroll regions preserve access to every column on small screens. Typography, color tokens, backend queries and chart interactions are unchanged.

## Compact layout across all pages

All authenticated pages share the 1560 px maximum workspace width and the same role-aware horizontal header. Trucks, Attendance, Dispatch and Maintenance pair their existing records with a right-hand filter panel. Dispatch keeps its route map in the main column. Reports pairs its charts and records with range/export controls and summaries. Drivers keeps the directory beside account creation; all Settings tabs retain their forms, coding tools and audit controls. Account and Company forms separate fields from save actions.

Driver pages pair attendance history, vehicle details, routes and maintenance history with their relevant controls and secondary information. Columns stack below 1100 px, forms adapt on smaller screens, and existing scrollable tables retain every column. No JavaScript, permissions, backend queries, brand tokens, typography or delivery-status choices were changed in this layout pass.

## Undo this update

Undo only the gold palette and Dark/Light appearance switch, returning to the preceding dark-only theme while keeping the compact layouts, search and heatmap:

```powershell
node .local-backups/undo-gold-theme-switcher.mjs
npm.cmd run build
```

Preview with `node .local-backups/undo-gold-theme-switcher.mjs --list`. Run this before any older step-specific rollback below. The utility verifies hashes and stops without writing when later edits are detected.

Undo only the latest dark-theme, Quick Search and heatmap update while keeping all previous compact layouts:

```powershell
node .local-backups/undo-dark-theme.mjs
npm.cmd run build
```

Preview with `node .local-backups/undo-dark-theme.mjs --list`. Undo this step before the older step-specific commands below. It restores the previous dark/gold header and white content theme and removes only the files introduced by this step. Hash checks stop the rollback if later edits are detected.

Undo only the latest global page-layout update, keeping the compact dashboards and previous navigation:

```powershell
node .local-backups/undo-global-layout.mjs
npm.cmd run build
```

Use `node .local-backups/undo-global-layout.mjs --list` to preview its scope. Undo this step before using the older step-specific rollback commands below; all steps can also be restored together with `undo.mjs --all`. The checkpoint verifies hashes and stops before writing if later edits are detected.

The original tracked source files were copied before editing into the local, ignored `.local-backups/ui-polish-.../before/` folder. No credentials were copied from `.env.local`. The checkpoint is specific to this checkout; it is not uploaded to Git.

Preview changes that can be undone:

```powershell
node .local-backups/undo.mjs --list
```

Undo all source changes made in this polishing pass:

```powershell
node .local-backups/undo.mjs --all
npm.cmd ci
npm.cmd run build
```

Stop a running development server before undoing. `npm.cmd ci` restores the old dependency lock, including removing Motion; the build regenerates the old production output. Run `npm.cmd run dev` again when ready.

Undo one file instead:

```powershell
node .local-backups/undo.mjs --file src/styles/tokens.css
```

The utility compares file hashes before writing. If it detects edits made after this pass, it stops before changing any selected files. It preserves Git history, the checkpoint, `.env.local`, database records and hosted settings. Restoring individual JavaScript or dependency files can leave dependent changes incompatible; use `--all` for a complete rollback.

To undo the compact dashboard arrangement while keeping horizontal navigation and all earlier behavior:

```powershell
node .local-backups/undo-compact-dashboard.mjs
npm.cmd run build
```

Use `node .local-backups/undo-compact-dashboard.mjs --list` to preview the affected files. This restores the previous dashboard arrangement and stops before writing if later edits are detected.

After undoing the compact dashboard arrangement, you can undo the horizontal-navigation update and return to the previous sidebar while keeping the earlier polish and two delivery-status choices:

```powershell
node .local-backups/undo-top-navigation.mjs
npm.cmd run build
```

Use `node .local-backups/undo-top-navigation.mjs --list` to preview its five-file scope. It also stops if later edits are detected.

## Validation

The gold/appearance pass passed 43 unit/DOM tests, the production build and the 17-entry source check. New checks cover preference persistence, pre-paint restoration, blocked storage, cross-tab synchronization, account-menu keyboard continuity, and recoloring charts without changing data or hidden series. All existing forms, dialogs and widget IDs remain intact. White primary-button labels have 4.72:1 contrast against the deeper gold fill. Browser visual and signed-in verification remain pending because no browser surface was available.

The dark-theme pass passed 37 unit/DOM tests, the Vite build and all 17 HTML source-entry checks. Additional coverage exercises Manila heatmap bucketing, keyboard/touch value inspection, role-scoped module search, synchronized chart/heatmap filters, request failures and stale responses. The original form and dialog markup and widget IDs were compared against the checkpoint and preserved. Primary white-on-violet text and muted labels pass 4.5:1 contrast. A browser was unavailable, so visual rendering and authenticated acceptance remain unverified.

Run `npm.cmd test`, `npm.cmd run build`, and `npm.cmd run check`. Additional regression coverage checks Manila date boundaries, actual trip aggregation, natural table sorting, sorting before pagination, stale-request handling and disclosure dismissal. Browser and signed-in acceptance results are recorded in the task handoff; automated checks do not substitute for a real Admin/Driver acceptance run.

The polishing pass passed 33 unit/DOM tests, the Vite production build, and the source checks. The undo utility was exercised against an isolated copy of all changed files: originals were restored byte-for-byte, new files were removed, unrelated files were preserved, and a later-edit conflict stopped the rollback before any files changed. Browser rendering and signed-in end-to-end acceptance could not be verified because this session had no available browser surface.
