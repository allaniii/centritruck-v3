import { $, el, icon, button, showDialog, setText, toast } from './ui.js';
import { appUrl } from '../config.js';
import { signOut } from '../auth/session.js';
import { list, command } from '../services/api.js';
import { dateTime } from '../utils/format.js';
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
export function mountLayout(profile, company) {
  const role = document.body.dataset.role;
  const current = document.body.dataset.page;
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
    a.href = appUrl(path === 'drivers' ? 'admin/settings.html#drivers' : `${role}/${path}.html`);
    a.setAttribute('aria-label', label);
    a.title = label;
    a.append(icon(image), el('span', '', label));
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
    const selected = role === 'admin' && current === 'settings' && location.hash === '#drivers' ? 'drivers' : current;
    nav.querySelectorAll('a').forEach((link) => {
      const active = link.dataset.page === selected;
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
      if (!$('#notifications-dialog').open) showDialog($('#notifications-dialog'));
      const target = $('#notifications-list');
      target.replaceChildren(el('p', 'muted', 'Loading notifications…'));
      try { await notifications(profile); }
      catch {
        const error = el('div', 'callout error-box', 'Could not load notifications. Please try again.');
        error.append(button('Retry', () => bell.click()));
        target.replaceChildren(error);
      }
    },
    'icon-button',
  );
  bell.append(icon('bell'));
  bell.classList.add('notification-toggle');
  bell.setAttribute('aria-label', 'Notifications');
  const count = el('span', 'notification-count');
  count.id = 'notification-count';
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
  head.append(
    el('h2', '', 'Notifications'),
    button('Close', () => nd.close()),
  );
  const body = el('div', 'dialog-body notice-list');
  body.id = 'notifications-list';
  body.append(el('p', 'muted', 'Loading notifications?'));
  nd.append(head, body);
  document.body.append(nd);
  nd.addEventListener('close', () => {
    document.body.classList.remove('locked');
    bell.focus();
  });
  document.addEventListener('dialog-open', (event) => enter(event.detail));
}
export async function notifications(profile) {
  if (!profile) throw new Error('Sign in to view notifications.');
  const { rows } = await list('notifications', { pageSize: 30 });
  const count = rows.filter((n) => !n.read_at).length;
  setText('#notification-count', count);
  $('#notification-count').hidden = !count;
  const target = $('#notifications-list');
  target.replaceChildren();
  if (!rows.length) target.append(el('p', 'muted', 'You have no notifications.'));
  rows.forEach((n) => {
    const path =
      profile.role === 'admin'
        ? n.kind === 'dispatch'
          ? 'dispatch'
          : n.kind === 'attendance'
            ? 'attendance'
            : 'maintenance'
        : n.kind === 'dispatch'
          ? 'delivery-status'
          : n.kind === 'attendance'
            ? 'attendance'
            : 'maintenance';
    const link = el('a', n.read_at ? '' : 'unread');
    link.href = appUrl(
      `${profile.role}/${path}.html?record=${encodeURIComponent(n.record_id || '')}&kind=${encodeURIComponent(n.kind)}`,
    );
    link.append(el('strong', '', n.title), el('p', 'muted', dateTime(n.created_at)));
    link.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await command('notification', { id: n.id });
        location.assign(link.href);
      } catch {
        toast('Could not mark the notification read. Please retry.', true);
      }
    });
    target.append(link);
  });
}
