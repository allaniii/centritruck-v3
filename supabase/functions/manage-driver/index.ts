import { authenticate, body, handler, HttpError } from '../_shared/http.ts';

Deno.serve(
  handler(async (req) => {
    const { admin, client, user } = await authenticate(req, true);
    const data = await body(req);
    if (data.action === 'delete') {
      const id = String(data.id || '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
        throw new HttpError(400, 'Provide a valid driver ID');
      // Return actionable errors before Auth's generic database-error response.
      const { error: checkError } = await client.rpc('check_driver_deletion', { p_driver: id });
      if (checkError) throw new HttpError(409, checkError.message);
      // The database trigger repeats the checks and cleans up application rows
      // within Auth's deletion transaction, including if a restore raced this call.
      const { error } = await admin().auth.admin.deleteUser(id);
      if (error) {
        const { error: latestCheck } = await client.rpc('check_driver_deletion', { p_driver: id });
        throw new HttpError(409, latestCheck?.message || 'Could not delete this driver. Please retry.');
      }
      return { id, deleted: true };
    }
    if (data.action && data.action !== 'create') throw new HttpError(400, 'Unknown driver action');
    const email = String(data.email || '')
      .trim()
      .toLowerCase();
    const fullName = String(data.full_name || '').trim();
    const password = String(data.password || '');
    const requestId = String(data.request_id || '');
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      !fullName ||
      fullName.length > 120 ||
      password.length < 12 ||
      password.length > 128 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)
    ) {
      throw new HttpError(
        400,
        'Provide a name, valid email, password of 12–128 characters and request ID',
      );
    }
    const phone = String(data.phone || '');
    const license = String(data.license_number || '');
    const expiry = String(data.license_expiry || '');
    if (phone.length > 40 || license.length > 80 || (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)))
      throw new HttpError(400, 'Invalid contact or license details');
    const service = admin();
    // Reconcile a lost response without resetting a password or adopting someone else's account.
    const findExisting = async () => {
      const { data: existing, error } = await service
        .from('profiles')
        .select('id,email')
        .eq('provision_key', requestId)
        .maybeSingle();
      if (error) throw new HttpError(503, 'Account lookup unavailable');
      if (existing && existing.email !== email)
        throw new HttpError(409, 'Use a new request ID for a different account');
      return existing;
    };
    const existing = await findExisting();
    if (existing) return { id: existing.id, reconciled: true };
    const { data: created, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: {
        provision_key: requestId,
        provisioned_by: user.id,
        phone,
        license_number: license,
        license_expiry: expiry,
      },
    });
    // Database triggers create the profile and driver on INSERT, then save details when
    // Auth attaches app_metadata on UPDATE. Both run inside Auth's transaction.
    if (error || !created.user) {
      const reconciled = await findExisting();
      if (reconciled) return { id: reconciled.id, reconciled: true };
      throw new HttpError(
        409,
        'Could not create this account. Check the email and password requirements.',
      );
    }
    return { id: created.user.id, reconciled: false };
  }),
);
