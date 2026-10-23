import { requireClient } from '../lib/supabase-client.js';
import { $, el, button } from '../components/ui.js';
import { errorMessage } from '../utils/format.js';

export async function liveUpdates(tables, refresh) {
  const client = requireClient();
  let timer;
  let busy = false;
  let rerun = false;
  let stopped = false;
  async function reconcile() {
    if (stopped || document.hidden) return;
    if (busy) {
      rerun = true;
      return;
    }
    busy = true;
    try {
      await refresh();
      $('#live-error')?.remove();
    } catch (error) {
      let notice = $('#live-error');
      if (!notice) {
        notice = el('div', 'callout error-box setup-notice');
        notice.id = 'live-error';
        notice.setAttribute('role', 'alert');
        $('#main')?.prepend(notice);
      }
      notice.replaceChildren(el('p', '', errorMessage(error)), button('Retry', reconcile));
    } finally {
      busy = false;
      if (rerun) {
        rerun = false;
        schedule();
      }
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(reconcile, 250);
  }
  let channel = client.channel(`centritruck-${crypto.randomUUID()}`);
  for (const table of tables)
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, schedule);
  channel.subscribe((status) => {
    // Subscribe then fetch: reconciles changes made while initial state was loading.
    if (status === 'SUBSCRIBED') schedule();
  });
  const poll = setInterval(reconcile, 30000);
  const onVisible = () => {
    if (!document.hidden) reconcile();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(poll);
    client.removeChannel(channel);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onVisible);
  };
  window.addEventListener('pagehide', stop, { once: true });
  await reconcile();
  return stop;
}
