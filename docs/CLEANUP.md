# Cleanup and packaging

This is a fresh build, not a PHP/MySQL migration. No existing user application files, database rows or external projects were deleted.

- Shared header/sidebar, forms/dialog helpers, table pagination, date/CSV formatting and backend calls were consolidated under `src/js/components`, `services` and `utils`.
- Every page keeps its editable HTML and role-specific JavaScript. No duplicated PHP, SPA router, compatibility API or unused framework is included.
- The temporary page-generation script, local formatter installation, intermediate contact sheets and command output logs are excluded from the ZIP. The generated final source is the editable source of record.
- `dist`, `node_modules`, tool caches, live `.env` files, secret files, old ZIPs and temporary outputs are excluded. `package-lock.json`, environment examples, migrations, tests, docs and source images are retained.
- All 25 references are preserved, including duplicate basenames with distinct numeric prefixes. No reference is used as a flattened functional page.
- No demo data, real personal data, production export, default password or live key is included.
- `supabase/seed.sql` is intentionally a documented no-op rather than silently adding sample coding rules or people.
- Dependency licenses are listed in THIRD_PARTY.md; installed package distributions retain their own full license files when restored with `npm ci`.
