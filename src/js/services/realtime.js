import { requireClient } from '../lib/supabase-client.js';
import { $, el, button } from '../components/ui.js';
import { errorMessage, dateTime } from '../utils/format.js';

export async function liveUpdates(tables, refresh, { client = requireClient() } = {}) {
  let timer;
  let busy = false;
  let rerun = false;
  let stopped = false;
  let suspended = false;
  let lastSynced;
  let realtimeHealthy = false;
  let status = $('#sync-status');
  if (!status) {
    status = el('p', 'muted sync-status'); status.id = 'sync-status'; status.setAttribute('role', 'status');
    $('#main .page-header')?.after(status);
  }
  function describe() {
    status.textContent = navigator.onLine === false ? `Offline. Showing previously loaded information${lastSynced ? ` from ${dateTime(lastSynced)}` : ''}. Changes require a connection.`
      : `${lastSynced ? `Last synced ${dateTime(lastSynced)}.` : 'Loading current information…'}${realtimeHealthy ? '' : ' Checking for updates every 30 seconds.'}`;
  }
  describe();
  async function reconcile() {
    if (stopped || suspended || document.hidden || navigator.onLine === false) { describe(); return; }
    if (busy) {
      rerun = true;
      return;
    }
    busy = true;
    try {
      await refresh();
      lastSynced = new Date().toISOString(); describe();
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
      status.textContent = `Refresh failed. ${lastSynced ? `Showing information from ${dateTime(lastSynced)}.` : 'Current information is unavailable.'} Use Retry to reconnect.`;
    } finally {
      busy = false;
      if (rerun) {
        rerun = false;
        schedule();
      }
    }
  }
  function schedule() {
    if (stopped || suspended) return;
    clearTimeout(timer);
    timer = setTimeout(reconcile, 250);
  }
  let channel, poll;
  function connect() {
    channel = client.channel(`centritruck-${crypto.randomUUID()}`);
    for (const table of tables)
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, schedule);
    channel.subscribe(state => {
      realtimeHealthy = state === 'SUBSCRIBED'; describe();
      if (realtimeHealthy) schedule();
    });
    poll = setInterval(reconcile, 30000);
  }
  connect();
  const onVisible = () => {
    if (!document.hidden) reconcile();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
  window.addEventListener('offline', describe);
  function pause() { clearTimeout(timer); clearInterval(poll); client.removeChannel(channel); }
  function onHide(event) {
    if (event.persisted) { suspended = true; pause(); }
    else stop();
  }
  function onShow(event) {
    if (event.persisted && suspended && !stopped) { suspended = false; connect(); void reconcile(); }
  }
  const stop = () => {
    if (stopped) return;
    stopped = true;
    pause();
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onVisible);
    window.removeEventListener('offline', describe);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('pageshow', onShow);
  };
  window.addEventListener('pagehide', onHide);
  window.addEventListener('pageshow', onShow);
  await reconcile();
  return stop;
}
