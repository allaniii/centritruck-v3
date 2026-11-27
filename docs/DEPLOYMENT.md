# Deployment and operational handover

Use the ordered steps in README.md for initial setup. This guide explains release checks and operational ownership.

## Two deployments

The frontend is static HTML/CSS/JavaScript. Netlify runs `npm run verify` and publishes only `dist` after source, unit/DOM, database, local recovery, and build checks pass. GitHub Actions runs the same gate on pushes/pull requests. Source checks run before the build; `npm run check:build` validates the freshly generated output after Vite replaces the previous `dist`. This avoids rejecting stale output while still blocking source/configuration files in the new publish directory. Node 24 is required by this verified toolchain. The backend is a separately managed Supabase project: migrations, Auth configuration, functions, Storage and Realtime. Deploying one does not deploy the other.

Use distinct development and production Supabase projects. Give the company ownership of the production Git repository, Netlify site, domain, Supabase organization, email sender and route-provider account. Do not tie recovery exclusively to a student's personal account.

## Netlify configuration

| Setting           | Value                                                           |
| ----------------- | --------------------------------------------------------------- |
| Base directory    | Folder containing package.json; blank if repository root        |
| Build command     | `npm run verify`                                                |
| Publish directory | `dist`                                                          |
| Node              | 24                                                              |
| Build environment | VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_APP_BASE |
| Normal base path  | `/`                                                             |
| SPA rewrite       | None                                                            |
| Missing page      | `404.html`                                                      |

`netlify.toml` includes the build settings and basic response headers. It does not include secrets. HTTPS is required in production. Check exact Auth recovery URLs and Edge `ALLOWED_ORIGINS` after you know the production domain. If the domain changes, update both, then rebuild any changed public environment values.

## Before opening access to the company

- Apply migrations and verify migration history, RLS, grants, view security and the private bucket. Review Supabase Advisors and `scripts/security-audit.sql`.
- Deploy both Edge Functions and secrets to production. A driver must be denied when invoking manage-driver; a publishable key without a user session is insufficient.
- Configure SMTP and confirm recovery mail arrives, opens in the requesting browser and returns to the production URL.
- Create controlled test accounts with both roles. Exercise truck/driver/assignment, dispatch, coding, attendance, delivery and private maintenance upload flows.
- Run the viewport/device matrix in TESTING.md. Check all direct HTML URLs and refreshes with both authorized and unauthorized users.
- Test temporary offline state, recovery, stale labels and duplicate submission handling. Ensure hidden tabs pause polling and returned tabs reconcile.
- Test anonymous/cross-driver API and Storage denial with the dedicated hosted test project. Do not point destructive test cases at company production.
- Confirm notifications link to the correct role-specific module and read state is saved.
- Remove or clearly identify test data through supported archive/cancel flows; do not delete operational history to hide a test failure.

## Administrator MFA rollout

Apply the migrations through `20261120000000_optional_admin_mfa.sql` and use the matching frontend and both Edge Functions in staging first. Verify that authenticator-app enrollment and verification are enabled in Supabase Auth. Administrator accounts start with MFA off. Existing verified factors stay enabled. For an enrolled administrator, fleet data, commands, exports, private images, and Edge operations require an MFA-verified session.

Exercise password-only sign-in before setup, opt-in, later sign-in, a rejected code, a backup authenticator, and **Turn off MFA** under **My Account → Password & Security**. Turning it off requires a fresh authenticator code and removes all factors. Sign in with just the password afterward and re-enroll to confirm the full cycle. Test password recovery, direct admin links, and database/API denial for an opted-in admin before verification. Confirm a driver can still sign in and work with a password.

For an existing production installation, coordinate application of the migrations, deployment of both Edge Functions, and publication of the matching frontend. The new frontend and functions call the database's MFA state RPC, so apply the migration before publishing them. Then verify both password-only and opted-in accounts on the deployed build.

### Hand off administrator access

1. Confirm that a company owner can independently access the production Supabase project, Netlify and the Git repository. Keep each administrator's CentriTruck sign-in and authenticators tied to their own company account.
2. Have the company project owner create a dedicated user under **Supabase Authentication → Users → Add user** using their verified company email and a strong, randomly generated initial password. Have the recipient use **Forgot password** in CentriTruck to set their own password via company email. Check production SMTP and the recovery redirect first.
3. On an existing installation, the company project owner assigns the admin role in the SQL Editor after confirming the exact Auth user ID and email. Replace the placeholder below with that ID. Confirm one row returns the intended email. Use `scripts/bootstrap-admin.sql` for the first administrator of an empty installation.

   ```sql
   update public.profiles
   set role = 'admin'
   where id = 'REPLACE_WITH_AUTH_USER_ID'::uuid and role = 'driver' and active
   returning id, email, role;
   ```

4. Have the incoming administrator sign in. If they opt in under **Password & Security**, have them verify their own authenticator, add a backup on a separate device, then sign out and sign back in using the backup.
5. Rehearse recovery with the company owner. An administrator can sign in with their verified backup if they lose one device. After confirming identity, the project owner can remove a lost factor through the [Supabase Auth Admin API](https://supabase.com/docs/reference/javascript/auth-admin-deletefactor) from a trusted server environment. If all factors are lost, the owner verifies identity, removes the lost factors, then clears the opt-in flag for that exact administrator in the SQL Editor so they can sign in and enroll again. Where theft is suspected, suspend access while investigating and re-establish credentials before restoring access.

   ```sql
   update public.profiles p
   set admin_mfa_opted_in = false, admin_mfa_disable_until = null
   where p.id = 'REPLACE_WITH_AUTH_USER_ID'::uuid and p.role = 'admin'
     and not exists (
       select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'
     )
   returning p.id, p.email;
   ```

6. Once the company confirms its access and recovery path, retire the outgoing person's CentriTruck access and remove their production provider access as appropriate.

## Quotas and service choices

Current provider terms and quotas must be checked before choosing a plan. This deliverable supplies a Netlify deployment target, not a promise of unlimited free hosting. Monitor build/bandwidth credits, Supabase database and Storage usage, egress, Auth/email limits, function invocations, realtime messages/connections, project pausing and backup availability.

Leaflet renders the map; OpenStreetMap supplies tiles; OpenRouteService supplies geocoding and heavy-goods-vehicle route estimates. These are separate services. Keep visible attribution. Respect tile usage policies; for larger traffic, configure a suitable tile provider with an appropriate agreement. ORS output is a planning estimate and is not proof that a particular truck may legally or physically travel every segment. No truck dimensions/weight restrictions or live GPS collection are implemented.

## Updates and rollback

1. Make source/schema changes on development first. Keep existing data and history.
2. Run unit/DOM/database tests, build and source checks. Run hosted and visual tests for affected workflows.
3. Back up production and record the current frontend deploy and backend migration versions.
4. Apply additive/backward-compatible database changes before deploying a frontend that depends on them.
5. Deploy functions, then frontend as needed. Confirm the production smoke test.
6. If frontend behavior regresses, restore the previous compatible Netlify deploy. For database changes use a reviewed forward fix or a rehearsed recovery process; never assume a frontend rollback reverses SQL.

Do not modify applied migrations or run a remote reset. Schema updates should be reviewed with both old and new frontend versions in mind, especially when a user may still have a previous browser tab open.

Apply both maintenance migrations through `20261121010000_preserve_next_maintenance_date.sql` before publishing the matching frontend. After the migrations, older Maintenance forms must be reloaded on the new frontend before they can review a report, book a linked service, or edit a service.

## Backup and restoration

README.md includes CLI export commands and the required Docker/PostgreSQL-client prerequisites. Keep backups encrypted and outside Git. Test restoration in an isolated project. Preserve Auth users, application records, migration history and the customization that creates profiles when Auth users are inserted. During data restoration disable triggers in the restore session according to the official Supabase instructions to avoid duplicate profile creation.

Database backups contain Storage metadata, not image bytes. Copy those separately and preserve object paths. Reconfigure production Auth URLs, SMTP, API keys, function secrets and hosting values after a recovery-project switch. Validate original user IDs, row counts, private-image access and generated ID sequences before declaring restoration successful.

Useful official references:

- https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/
- https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/
- https://www.netlify.com/legal/terms-of-use/
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/functions/auth
- https://operations.osmfoundation.org/policies/tiles/
- https://openrouteservice.org/terms-of-service/
