import { appUrl, configured } from '../config.js';
import { getProfile } from './session.js';
import { portalUrl } from './mfa.js';
try {
  const profile = configured ? await getProfile() : null;
  location.replace(profile?.active ? await portalUrl(profile) : appUrl('login.html'));
} catch {
  location.replace(appUrl('login.html'));
}
