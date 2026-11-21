import { supabase, requireClient } from '../lib/supabase-client.js';
import { appUrl } from '../config.js';
import { one } from '../services/api.js';
import { clearFormDrafts } from '../services/form-draft.js';
import { adminMfaState, mfaChallengePage, portalUrl } from './mfa.js';
export async function getProfile() {
  const {
    data: { user },
    error,
  } = await requireClient().auth.getUser();
  if (
    error &&
    error.name !== 'AuthSessionMissingError' &&
    error.status !== 401 &&
    error.status !== 403
  )
    throw error;
  if (error || !user) return null;
  return one('profiles', 'id', user.id);
}
export async function signOut() {
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }
  clearFormDrafts();
  location.assign(appUrl('login.html'));
}
export async function guard(role) {
  const profile = await getProfile();
  if (!profile?.active) {
    clearFormDrafts();
    if (supabase) await supabase.auth.signOut({ scope: 'local' });
    location.replace(appUrl('login.html'));
    return null;
  }
  if (role && role !== profile.role) {
    location.replace(await portalUrl(profile));
    return null;
  }
  if (profile.role === 'admin') {
    const state = await adminMfaState();
    if (state === 'verify' || state === 'recovery') {
      location.replace(appUrl(mfaChallengePage));
      return null;
    }
  }
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { clearFormDrafts(); location.replace(appUrl('login.html')); }
  });
  return profile;
}
