import { appUrl } from '../config.js';
import { requireClient } from '../lib/supabase-client.js';

export const mfaChallengePage = 'login.html?mfa=verify';

export async function adminMfaState(client = requireClient()) {
  const { data, error } = await client.rpc('admin_mfa_state');
  if (error) throw error;
  if (!['off', 'on', 'verify', 'recovery'].includes(data))
    throw new Error('Administrator session unavailable. Sign in again.');
  return data;
}

export async function portalUrl(profile, client) {
  if (profile.role !== 'admin') return appUrl('driver/dashboard.html');
  const state = await adminMfaState(client);
  return appUrl(state === 'on' || state === 'off' ? 'admin/dashboard.html' : mfaChallengePage);
}

export async function authenticatorFactors(client = requireClient()) {
  const { data, error } = await client.auth.mfa.listFactors();
  if (error) throw error;
  return data;
}

export async function verifyAuthenticator(factorId, code, client = requireClient()) {
  if (!/^\d{6}$/.test(code.trim())) throw new Error('Enter the six-digit code from your authenticator app.');
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
  if (error) throw new Error('Could not verify the code. Try a fresh code from your authenticator app.');
  const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || assurance.data?.currentLevel !== 'aal2')
    throw new Error('Your session could not be verified. Sign in again.');
}

export async function disableAdministratorMfa(verifiedFactorId, client = requireClient()) {
  const { all } = await authenticatorFactors(client);
  const approval = await client.rpc('authorize_admin_mfa_disable');
  if (approval.error) throw new Error(approval.error.message);
  // Delete the freshly verified method last so the current session can finish.
  const ordered = [...all.filter(factor => factor.id !== verifiedFactorId), { id: verifiedFactorId }];
  for (const { id } of ordered) {
    const { error } = await client.auth.mfa.unenroll({ factorId: id });
    if (error && error.code !== 'mfa_factor_not_found') break;
  }
  if ((await adminMfaState(client)) !== 'off')
    throw new Error('Could not finish turning off MFA. Your account still requires verification. Try again or contact your CentriTruck account owner.');
  // Auth can keep the old assurance in the cached JWT until it is refreshed.
  await client.auth.refreshSession();
}
