import { appUrl, configured } from '../config.js';
import { getProfile } from './session.js';
try {
  const profile = configured ? await getProfile() : null;
  location.replace(
    appUrl(
      profile?.active
        ? `${profile.role === 'admin' ? 'admin' : 'driver'}/dashboard.html`
        : 'login.html',
    ),
  );
} catch {
  location.replace(appUrl('login.html'));
}
