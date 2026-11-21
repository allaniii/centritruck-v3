import { passwordVerificationClient, requireClient } from '../lib/supabase-client.js';

// Keep the administrator's MFA session when verifying their current password.
export async function changePassword(profile, data, client = requireClient(), createVerifier = passwordVerificationClient) {
  if (!data.current_password) throw new Error('Enter your current password.');
  if (typeof data.password !== 'string' || data.password.length < 12 || data.password.length > 128)
    throw new Error('Use a new password between 12 and 128 characters.');
  if (data.password !== data.confirm_password) throw new Error('The new passwords do not match.');
  if (data.password === data.current_password) throw new Error('Choose a password different from your current password.');
  const verifier = profile.role === 'admin' ? createVerifier() : client;
  const { data: verified, error } = await verifier.auth.signInWithPassword({ email: profile.email, password: data.current_password });
  if (error) throw new Error('Could not verify your current password. Check it and try again.');
  if (verifier !== client) {
    const { error: signOutError } = await verifier.auth.signOut({ scope: 'local' });
    if (signOutError) throw signOutError;
  }
  if (verified.user?.id !== profile.id) throw new Error('Your account changed. Sign out and sign in again before changing your password.');
  const result = await client.auth.updateUser({ password: data.password, current_password: data.current_password });
  if (result.error) throw result.error;
}
