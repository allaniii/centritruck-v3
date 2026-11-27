# Editing CentriTruck in VS Code

Open the complete `centritruck` folder in VS Code so search and imports cover all files. Run `npm.cmd run dev` in its PowerShell terminal. Save edits and refresh the local address; Vite usually reloads automatically. Do not edit files in `dist` or `node_modules`.

## Where each page lives

Every page has its own HTML and JavaScript. The HTML contains editable headings, forms, tabs, cards and semantic structure. Its JavaScript loads authorized records, renders tables and attaches actions.

| Page                     | HTML                                | JavaScript                               |
| ------------------------ | ----------------------------------- | ---------------------------------------- |
| Sign in / recovery       | `login.html`, `reset-password.html` | `src/js/auth/login.js`                   |
| Root redirect            | `index.html`                        | `src/js/auth/index.js`                   |
| Administrator dashboard  | `admin/dashboard.html`              | `src/js/pages/admin/dashboard.js`        |
| Trucks                   | `admin/trucks.html`                 | `src/js/pages/admin/trucks.js`           |
| Driver Accounts (Settings) | `admin/settings.html`                | `src/js/pages/admin/drivers.js`          |
| Dispatch                 | `admin/dispatch.html`               | `src/js/pages/admin/dispatch.js`         |
| Maintenance              | `admin/maintenance.html`            | `src/js/pages/admin/maintenance.js`      |
| Administrator attendance | `admin/attendance.html`             | `src/js/pages/admin/attendance.js`       |
| Reports                  | `admin/reports.html`                | `src/js/pages/admin/reports.js`          |
| Settings                 | `admin/settings.html`               | `src/js/pages/admin/settings.js`         |
| Driver dashboard         | `driver/dashboard.html`             | `src/js/pages/driver/dashboard.js`       |
| Driver attendance        | `driver/attendance.html`            | `src/js/pages/driver/attendance.js`      |
| My Truck                 | `driver/my-truck.html`              | `src/js/pages/driver/my-truck.js`        |
| Delivery Status          | `driver/delivery-status.html`       | `src/js/pages/driver/delivery-status.js` |
| Driver maintenance       | `driver/maintenance.html`           | `src/js/pages/driver/maintenance.js`     |

## Common changes

| Change                                     | Edit                                                          |
| ------------------------------------------ | ------------------------------------------------------------- |
| Colors, font fallback, sidebar width       | `src/styles/tokens.css`                                       |
| Global labels/inputs/accessibility         | `src/styles/base.css`                                         |
| Desktop/sidebar/mobile grid layout         | `src/styles/layout.css`                                       |
| Buttons, cards, tables, badges, dialogs    | `src/styles/components.css`                                   |
| Fade/pressed states and reduced motion     | `src/styles/animations.css`                                   |
| Login photo/layout                         | `src/styles/pages/login.css`, `public/images/login-truck.jpg` |
| Sidebar links, brand text, user header     | `src/js/components/layout.js`                                 |
| Basic icon paths, modal/form helpers       | `src/js/components/ui.js`                                     |
| Pagination and table cells                 | `src/js/components/table.js`                                  |
| Chart options                              | `src/js/components/charts.js`                                 |
| Map tiles, attribution, route display      | `src/js/components/route-map.js`                              |
| Company contact/name/threshold/area        | Use Administrator Settings; these are database values         |
| URL/base/public key                        | `.env.local`, `src/js/config.js`                              |
| Login/session routing                      | `src/js/auth/session.js`                                      |
| Queries and protected command calls        | `src/js/services/api.js`                                      |
| Realtime/polling/reconnect state           | `src/js/services/realtime.js`, `inbox.js`                     |
| Images/progress/size checks                | `src/js/services/uploads.js`                                  |
| Manila time and CSV formula protection     | `src/js/utils/format.js`                                      |
| Business rules/RLS/schema                  | New SQL migrations under `supabase/migrations/`               |
| Privileged account creation / external API | `supabase/functions/manage-driver/`, `route-proxy/`           |

For example, change a visible page heading by editing its `<h1>` text. Keep IDs such as `trucks-table`, field `name` values and `data-*` hooks unless you also update their JavaScript references. A label can change without changing the database field name.

Use VS Code **Ctrl+Shift+F** to find a label, class, function or table across the whole project. Search `data-icon`, `data-tab` or a field name to find related markup and event handlers. The source is formatted for reading; there is no large SPA renderer hiding every screen in one file.

## Forms and statuses

Forms use native labels, required fields, a shared pending flag and a persistent request UUID for an unchanged retry. Only show success after the server accepts the operation. Use `textContent` / the `el()` helper for record values, not interpolated `innerHTML`. The only `innerHTML` helper contains trusted local SVG icon paths.

Changing validation only in HTML is insufficient. Also update the database boundary and its tests. Status choices must match SQL constraints and the lifecycle in DATABASE.md. Do not allow a driver to submit ownership IDs or client-generated authoritative timestamps.

## Adding a page

1. Add an HTML file in `admin/` or `driver/`, with viewport, page metadata, header mount, main element and its module script.
2. Add the matching page module and call `startPage()` before loading private records.
3. Add navigation in `layout.js` if appropriate.
4. Vite discovers root/admin/driver HTML entries automatically. Run `npm.cmd run build` and `npm.cmd run check` to verify it appears in `dist`.
5. Add an actual backend operation if needed; a button without a handler is not complete.

## Changing the database

Create a new migration using the pinned CLI, review permissions, test on development, then apply it once to each environment. Never alter the initial file after it has been applied to your project. The public `command` RPC routes to an intentionally privileged private transaction dispatcher; its internal checks and table-write revocations must stay together.

Do not move `private` helpers into a public Data API schema or grant direct table writes to work around permission errors. For a new read view use `security_invoker=true`. For a new table enable RLS and explicitly grant only the required operations. Extend the database tests before changing sensitive workflows.

## Editing with a coding assistant

Provide the full folder/repository, describe the exact page and desired behavior, and point to `docs/REQUIREMENTS.md`, `docs/DATABASE.md` and relevant screenshots. Ask the assistant to preserve the multi-page architecture, existing IDs, RLS boundaries and mobile hierarchy. Review its changes in version control and run the commands in TESTING.md before deployment.
