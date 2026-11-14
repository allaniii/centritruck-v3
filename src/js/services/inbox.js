import { requireClient } from '../lib/supabase-client.js';
import { notifications } from '../components/layout.js';
import { getProfile, signOut } from '../auth/session.js';

/** Inbox refresh is separate from operational page refresh; it never changes a form. */
export function watchInbox(profile, {
  client = requireClient(), loadProfile = getProfile, loadNotifications = notifications, onInactive = signOut,
} = {}) {
  let busy = false;
  let timer;
  let stopped = false;
  let rerun = false;
  async function refresh() {
    if (stopped || document.hidden) return;
    if (busy) { rerun = true; return; }
    busy = true;
    rerun = false;
    try {
      const current = await loadProfile();
      if (stopped) return;
      if (!current?.active) {
        await onInactive();
        return;
      }
      await loadNotifications(current);
    } catch {
      /* Leave the previous inbox in place during a network interruption. */
    } finally {
      busy = false;
      // Coalesce events received during an in-flight request into one fresh read.
      if (rerun && !stopped) schedule();
    }
  }
  function schedule() {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(refresh, 300);
  }
  const channel = client
    .channel(`inbox-${profile.id}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${profile.id}`,
      },
      schedule,
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') schedule();
    });
  const poll = setInterval(refresh, 30000);
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('online', schedule);
  const onHide = event => { if (!event.persisted) stop(); };
  const onShow = event => { if (event.persisted) schedule(); };
  window.addEventListener('pageshow', onShow);
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    clearInterval(poll);
    client.removeChannel(channel);
    document.removeEventListener('visibilitychange', schedule);
    window.removeEventListener('online', schedule);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('pageshow', onShow);
  }
  window.addEventListener('pagehide', onHide);
  return stop;
}
