import { configured } from './config.js';
import { guard } from './auth/session.js';
import { mountLayout, notifications } from './components/layout.js';
import { $, $$, el, initDialogs, icon, toast } from './components/ui.js';
import { one } from './services/api.js';
import { watchInbox } from './services/inbox.js';
import { openLinkedRecord } from './services/linked-record.js';
import { errorMessage } from './utils/format.js';

export async function startPage() {
  let profile = null;
  let company = null;
  try {
    if (configured) {
      [profile, company] = await Promise.all([
        guard(document.body.dataset.role),
        one('company_settings', 'id', true),
      ]);
      if (!profile) return null;
    }
    mountLayout(profile, company);
    initDialogs();
    $$('[data-icon]').forEach((node) => node.append(icon(node.dataset.icon)));
    if (!configured)
      throw new Error(
        'Supabase is not configured. Follow README.md: create .env.local with your project URL and publishable key, apply the migration, then restart Vite.',
      );
    // Inbox requests must not delay the operational page's initial fetch.
    void notifications(profile).catch(() => toast('Notifications are temporarily unavailable.', true));
    $('#live-state').textContent = 'Connected';
    $('#live-state').classList.remove('stale');
    watchInbox(profile);
    void openLinkedRecord();
    return { profile, company };
  } catch (error) {
    if (!$('#app-sidebar')) mountLayout(profile, company);
    const notice = el('div', 'callout error-box setup-notice', errorMessage(error));
    notice.setAttribute('role', 'alert');
    $('#main').prepend(notice);
    $$('main button,main input,main select,main textarea').forEach(
      (node) => (node.disabled = true),
    );
    return null;
  }
}
