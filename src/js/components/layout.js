import { $, el, icon, button, showDialog, setText, toast, enhanceTaskControls } from './ui.js';
import { appUrl } from '../config.js';
import { signOut } from '../auth/session.js';
import { command, list } from '../services/api.js';
import { fetchNotifications, createNotificationLoader, NOTIFICATION_PAGE_SIZE } from '../services/notifications.js';
import { renderNotificationList } from './notification.js';
import { disclosure } from './disclosure.js';
import { enter } from './motion.js';
import { quickSearch } from './quick-search.js';
import { initTheme, syncThemeControls } from '../theme.js';

const admin = [
  ['dashboard', 'Dashboard', 'dashboard'],
  ['trucks', 'Trucks', 'truck'],
  ['dispatch', 'Dispatch', 'dispatch'],
  ['drivers', 'Drivers', 'user'],
  ['maintenance', 'Maintenance', 'maintenance'],
  ['attendance', 'Attendance', 'attendance'],
  ['reports', 'Reports', 'reports'],
  ['settings', 'Settings', 'settings'],
];
const driver = [
  ['dashboard', 'Dashboard', 'dashboard'],
  ['attendance', 'Attendance', 'attendance'],
  ['my-truck', 'My Truck', 'truck'],
  ['delivery-status', 'Delivery Status', 'dispatch'],
  ['maintenance', 'Maintenance', 'maintenance'],
];
let notificationPage = 0, unreadOnly = false;
let committedNotificationPage = 0, committedUnreadOnly = false;
export function mountLayout(profile, company) {
  document.body.classList.add('task-interface');
  enhanceTaskControls();
  const role = document.body.dataset.role;
  const current = document.body.dataset.page;
  if (!$('#app-footer')) {
    const footer = el('footer', 'app-footer', '\u00a9 2026 All rights reserved. Developed by LogiTech');
    footer.id = 'app-footer';
    $('main').after(footer);
  }
  const brand = el('a', 'brand');
  brand.href = appUrl(`${role}/dashboard.html`);
  const name = el('span', '', 'CentriTruck');
  name.append(el('small', '', 'Fleet Management'));
  const logo = el('img', 'brand-logo');
  logo.src = appUrl('images/logo.jpg');
  logo.alt = '';
  logo.width = 36;
  logo.height = 36;
  brand.append(logo, name);
  const nav = el('nav', 'top-nav');
  nav.id = 'app-navigation';
  nav.setAttribute('aria-label', 'Main navigation');
  nav.tabIndex = 0;
  (role === 'admin' ? admin : driver).forEach(([path, label, image]) => {
    const a = el('a', 'nav-link');
    a.dataset.page = path;
    a.href = appUrl(`${role}/${path}.html`);
    a.setAttribute('aria-label', label);
    a.title = label;
    a.append(icon(image), el('span', 'nav-label', label));
    // Warm the destination document while the user approaches a navigation link.
    const prefetch = () => {
      if (a.getAttribute('aria-current') || a.dataset.prefetched) return;
      a.dataset.prefetched = 'true';
      const hint = document.createElement('link');
      hint.rel = 'prefetch';
      hint.href = a.href;
      hint.as = 'document';
      document.head.append(hint);
    };
    a.addEventListener('pointerenter', prefetch, { once: true });
    a.addEventListener('focus', prefetch, { once: true });
    nav.append(a);
  });
  function highlightNavigation() {
    nav.querySelectorAll('a').forEach((link) => {
      const active = link.dataset.page === current;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    nav.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  window.addEventListener('hashchange', highlightNavigation);
  const header = $('#app-header');
  header.className = 'app-header top-header';
  const right = el('div', 'header-right');
  const bell = button(
    '',
    async () => {
      if (!$('#notifications-dialog').open) showDialog($('#notifications-dialog'), { dismissOnBackdrop: true });
      const target = $('#notifications-list');
      target.setAttribute('aria-busy', 'true');
      target.querySelector('.notification-load-error')?.remove();
      try { await notifications(profile); }
      catch {
        const error = el('div', 'callout error-box notification-load-error', 'Could not load notifications. Please try again.');
        error.setAttribute('role', 'alert');
        error.append(button('Retry', () => bell.click()));
        target.prepend(error);
      } finally { target.removeAttribute('aria-busy'); }
    },
    'icon-button',
  );
  bell.append(icon('bell'));
  bell.classList.add('notification-toggle');
  bell.setAttribute('aria-label', 'Notifications');
  bell.setAttribute('aria-haspopup', 'dialog');
  bell.setAttribute('aria-controls', 'notifications-dialog');
  const count = el('span', 'notification-count');
  count.id = 'notification-count';
  count.setAttribute('aria-hidden', 'true');
  count.hidden = true;
  bell.append(count);
  const profileArea = el('div', 'profile-area');
  const user = el('button', 'user-block profile-toggle');
  user.type = 'button';
  user.setAttribute('aria-label', 'Account options');
  const userInfo = el('span', 'user-info');
  userInfo.append(
    el('strong', '', profile?.full_name || 'Account'),
    el('small', '', role === 'admin' ? 'Administrator' : 'Driver'),
  );
  const initials = (profile?.full_name || 'CT')
    .split(' ')
    .map((s) => s[0])
    .slice(0, 2)
    .join('');
  const chevron = icon('chevron');
  chevron.classList.add('profile-chevron');
  user.append(el('span', 'avatar', initials), userInfo, chevron);
  const profileMenu = el('nav', 'profile-menu');
  profileMenu.id = 'profile-menu';
  profileMenu.setAttribute('aria-label', 'Account');
  for (const [section, label] of [['profile', 'My Profile'], ['security', 'Password & Security'], ['preferences', 'Notification Preferences']]) {
    const link = el('a', '', label);
    link.href = appUrl(`${role}/account.html#${section}`);
    profileMenu.append(link);
  }
  const signout = button('Sign Out', signOut);
  signout.prepend(icon('logout'));
  const themeToggle = el('button', 'theme-switch');
  themeToggle.type = 'button';
  themeToggle.dataset.themeToggle = '';
  themeToggle.setAttribute('role', 'switch');
  themeToggle.setAttribute('aria-label', 'Dark Mode');
  const themeLabel = el('span');
  themeLabel.dataset.themeLabel = '';
  const themeTrack = el('span', 'theme-switch-track');
  themeTrack.setAttribute('aria-hidden', 'true');
  themeToggle.append(themeLabel, themeTrack);
  profileMenu.append(themeToggle);
  const themeMessage = el('p', 'theme-menu-message');
  themeMessage.dataset.themeMessage = '';
  themeMessage.setAttribute('role', 'status');
  profileMenu.append(themeMessage);
  if (role === 'driver' && company?.phone) {
    const contact = el('a', 'owner-contact', `Contact Owner · ${company.phone}`);
    contact.href = `tel:${company.phone.replace(/[^+\d]/g, '')}`;
    profileMenu.append(contact);
  }
  profileMenu.append(signout);
  disclosure(user, profileMenu);
  profileArea.append(user, profileMenu);
  right.append(quickSearch(nav), bell);
  right.append(profileArea);
  header.append(brand, nav, right);
  initTheme();
  syncThemeControls();
  highlightNavigation();
  const nd = el('dialog', 'dialog');
  nd.id = 'notifications-dialog';
  nd.setAttribute('aria-label', 'Notifications');
  const head = el('div', 'dialog-head');
  const headerActions = el('div', 'actions notification-header-actions');
  const markAll = el('button', 'button', 'Mark all as read');
  markAll.id = 'notification-read-all';
  markAll.type = 'button';
  markAll.disabled = true;
  headerActions.append(markAll, button('Close', () => nd.close()));
  head.append(el('h2', '', 'Notifications'), headerActions);
  const body = el('div', 'dialog-body notice-list');
  body.id = 'notifications-list';
  body.append(el('p', 'muted', 'Loading notifications…'));
  const tools = el('div', 'notification-tools');
  const readStatus = el('p', 'notification-read-status');
  readStatus.setAttribute('role', 'status');
  let markAllRequestId;
  markAll.addEventListener('click', async () => {
    if (markAll.disabled) return;
    markAll.setAttribute('aria-busy', 'true');
    syncMarkAllButton();
    readStatus.textContent = '';
    try {
      if (!markAll.dataset.refreshPending) {
        markAllRequestId ||= crypto.randomUUID();
        await command('notification_read_all', {}, markAllRequestId);
        markAll.dataset.refreshPending = 'true';
      }
      if (unreadOnly) notificationPage = 0;
      await notifications(profile);
      markAllRequestId = undefined;
      delete markAll.dataset.refreshPending;
      readStatus.textContent = unreadNotifications ? 'Marked as read. New notifications are available.' : 'All notifications marked as read.';
    } catch {
      readStatus.textContent = markAll.dataset.refreshPending
        ? 'Marked as read. Could not refresh the list. Select Retry refresh.'
        : 'Could not mark notifications as read. Please try again.';
    } finally {
      markAll.removeAttribute('aria-busy');
      syncMarkAllButton();
    }
  });
  const unreadLabel = el('label', '', 'Unread only');
  const unread = el('input'); unread.type = 'checkbox';
  async function changeFeed(page, onlyUnread) {
    if (tools.getAttribute('aria-busy') === 'true') return;
    tools.setAttribute('aria-busy', 'true');
    unread.disabled = true;
    notificationPage = page; unreadOnly = onlyUnread;
    try {
      await notifications(profile);
      body.scrollTop = 0;
    }
    catch (error) { notificationPage = committedNotificationPage; unreadOnly = committedUnreadOnly; unread.checked = unreadOnly; throw error; }
    finally {
      tools.removeAttribute('aria-busy');
      unread.disabled = false;
    }
  }
  unread.onchange = async () => { try { await changeFeed(0, unread.checked); } catch { toast('Could not filter notifications. Previous results retained; retry.', true); } };
  unreadLabel.prepend(unread);
  function pageButton(id, label, step) {
    const control = el('button', 'button', label);
    control.id = id;
    control.type = 'button';
    control.disabled = true;
    control.addEventListener('click', async () => {
      if (control.disabled) return;
      try { await changeFeed(notificationPage + step, unreadOnly); }
      catch { toast('Could not change notification pages. Please try again.', true); }
    });
    return control;
  }
  const page = el('span', 'notification-page'); page.id = 'notification-page'; page.setAttribute('aria-live', 'polite');
  const paging = el('div', 'notification-paging');
  paging.append(pageButton('notification-previous', 'Previous', -1), pageButton('notification-next', 'Next', 1));
  tools.append(unreadLabel, page, paging, readStatus);
  nd.append(head, tools, body);
  document.body.append(nd);
  nd.addEventListener('close', () => {
    document.body.classList.remove('locked');
    bell.focus();
  });
  document.addEventListener('dialog-open', (event) => enter(event.detail));
}
let unreadNotifications = 0;
function syncMarkAllButton() {
  const control = $('#notification-read-all');
  if (!control) return;
  const busy = control.getAttribute('aria-busy') === 'true';
  const refreshPending = control.dataset.refreshPending === 'true';
  control.disabled = busy || (!unreadNotifications && !refreshPending);
  control.textContent = busy
    ? (refreshPending ? 'Refreshing…' : 'Marking as read…')
    : (refreshPending ? 'Retry refresh' : 'Mark all as read');
}
function updateNotificationCount(count) {
  unreadNotifications = count;
  setText('#notification-count', count > 99 ? '99+' : count);
  $('#notification-count').hidden = !count;
  $('.notification-toggle')?.setAttribute('aria-label', count ? `Notifications, ${count} unread` : 'Notifications');
  syncMarkAllButton();
}
export const notifications = createNotificationLoader(profile => fetchNotifications(profile, list, { page: notificationPage, unreadOnly }), (feed, profile) => {
  const target = $('#notifications-list');
  if (!target) return;
  committedNotificationPage = feed.page || 0; committedUnreadOnly = Boolean(feed.unreadOnly);
  renderNotificationList(target, feed.items, profile, async (notification, href) => {
    if (notification.unread) {
      await command('notification', { id: notification.id });
      notification.unread = false;
      updateNotificationCount(Math.max(0, unreadNotifications - 1));
    }
    if (href) location.assign(href);
    else {
      try { await notifications(profile); }
      catch {
        // The write succeeded; preserve its acknowledgement during a failed read.
        toast('Marked as read. Inbox refresh is temporarily unavailable.');
      }
    }
  });
  updateNotificationCount(feed.unreadCount);
  const total = feed.total ?? 0;
  const count = feed.items.length;
  const offset = committedNotificationPage * NOTIFICATION_PAGE_SIZE;
  if ($('#notification-previous')) $('#notification-previous').disabled = offset === 0;
  if ($('#notification-next')) $('#notification-next').disabled = offset + NOTIFICATION_PAGE_SIZE >= total;
  setText('#notification-page', count ? `${offset + 1}–${offset + count} of ${total}` : '0 notifications');
  if (!count && notificationPage > 0) {
    notificationPage = Math.min(notificationPage - 1, Math.max(0, Math.ceil(total / NOTIFICATION_PAGE_SIZE) - 1));
    void notifications(profile).catch(() => {});
  }
});
