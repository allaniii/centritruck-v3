import { requireClient } from '../lib/supabase-client.js';
import { notifications } from '../components/layout.js';
import { getProfile, signOut } from '../auth/session.js';

/** Inbox refresh is separate from operational page refresh; it never changes a form. */
export function watchInbox(profile) {
  const client = requireClient();
  let busy = false;
  let timer;
  let stopped = false;
  async function refresh() {
    if (stopped || busy || document.hidden) return;
    busy = true;
    try {
      const current = await getProfile();
      if (!current?.active) {
        await signOut();
        return;
      }
      await notifications(current);
    } catch {
      /* Leave the previous inbox in place during a network interruption. */
    } finally {
      busy = false;
    }
  }
  function schedule() {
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
  window.addEventListener(
    'pagehide',
    () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(poll);
      client.removeChannel(channel);
      document.removeEventListener('visibilitychange', schedule);
    },
    { once: true },
  );
}
