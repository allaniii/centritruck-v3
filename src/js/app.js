import { configured } from './config.js';
import { guard } from './auth/session.js';
import { mountLayout, notifications } from './components/layout.js';
import { $, $$, el, button, initDialogs, icon, toast } from './components/ui.js';
import { one } from './services/api.js';
import { watchInbox } from './services/inbox.js';
import { openLinkedRecord } from './services/linked-record.js';
import { errorMessage, isNetworkError } from './utils/format.js';

export async function startPage() {
  let profile = null;
  let company = null;
  try {
    if (configured) {
      profile = await guard(document.body.dataset.role);
      if (!profile) return null;
      company = await one('company_settings', 'id', true);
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
    watchInbox(profile);
    void openLinkedRecord();
    return { profile, company };
  } catch (error) {
    if (!$('#app-navigation')) mountLayout(profile, company);
    $$('main button:not([data-theme-toggle]),main input,main select,main textarea').forEach(
      (node) => (node.disabled = true),
    );
    const notice = el('div', 'callout error-box setup-notice');
    const networkError = isNetworkError(error);
    const message = el('p', '', networkError
      ? 'Could not reach Supabase to load this page. Check your connection, then try again.'
      : errorMessage(error));
    message.setAttribute('role', 'alert');
    notice.append(message);
    if (configured) notice.append(button('Retry', () => location.reload()));
    $('#main').prepend(notice);
    return null;
  }
}
