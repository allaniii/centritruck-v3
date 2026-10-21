import { $, el, icon, button, showDialog, setText, toast } from './ui.js';
import { appUrl } from '../config.js';
import { signOut } from '../auth/session.js';
import { list, command } from '../services/api.js';
import { dateTime } from '../utils/format.js';

const admin = [
  ['dashboard', 'Dashboard', 'dashboard'],
  ['trucks', 'Trucks', 'truck'],
  ['drivers', 'Drivers', 'user'],
  ['dispatch', 'Dispatch', 'dispatch'],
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
  const sidebar = el('aside', 'sidebar');
  sidebar.id = 'app-sidebar';
  sidebar.setAttribute('aria-label', 'Main navigation');
  const brand = el('a', 'brand');
  brand.href = appUrl(`${role}/dashboard.html`);
  const name = el('span', '', 'CentriTruck');
  name.append(el('small', '', 'Fleet management'));
  const logo = el('img', 'brand-logo');
  logo.src = appUrl('images/logo.jpg');
  logo.alt = '';
  logo.width = 36;
  logo.height = 36;
  brand.append(logo, name);
  sidebar.append(brand);
  const nav = el('nav');
  (role === 'admin' ? admin : driver).forEach(([path, label, image]) => {
    const a = el('a', `nav-link ${path === current ? 'active' : ''}`);
    a.href = appUrl(`${role}/${path}.html`);
    a.append(icon(image), el('span', '', label));
    if (path === current) a.setAttribute('aria-current', 'page');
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
  sidebar.append(nav);
  const bottom = el('div', 'sidebar-bottom');
  if (role === 'driver' && company?.phone) {
    const contact = el('a', 'sidebar-contact', `Contact Owner · ${company.phone}`);
    contact.href = `tel:${company.phone.replace(/[^+\d]/g, '')}`;
    bottom.append(contact);
  }
  const logout = button('Sign Out', signOut, 'nav-link');
  logout.prepend(icon('logout'));
  bottom.append(logout);
  sidebar.append(bottom);
  document.body.prepend(sidebar);
  const header = $('#app-header');
  header.className = 'app-header';
  const left = el('div', 'actions');
  const menu = button(
    '',
    () => {
      const drawer = $('#nav-drawer');
      drawer.append(sidebar);
      menu.setAttribute('aria-expanded', 'true');
      showDialog(drawer);
    },
    'icon-button mobile-menu',
  );
  menu.append(icon('menu'));
  menu.setAttribute('aria-label', 'Open navigation');
  menu.setAttribute('aria-controls', 'nav-drawer');
  menu.setAttribute('aria-expanded', 'false');
  const crumb = el('div', 'breadcrumb');
  crumb.append(
    el('span', '', role === 'admin' ? 'Admin' : 'Driver'),
    el('span', '', '/'),
    el('span', '', document.body.dataset.title),
  );
  left.append(menu, crumb);
  const right = el('div', 'header-right');
  const live = el('span', 'live-state stale', 'Connecting');
  live.id = 'live-state';
  live.setAttribute('role', 'status');
  const bell = button(
    '',
    async () => {
      await notifications(profile);
      showDialog($('#notifications-dialog'));
    },
    'icon-button',
  );
  bell.append(icon('bell'));
  bell.setAttribute('aria-label', 'Notifications');
  const count = el('span', 'notification-count');
  count.id = 'notification-count';
  count.hidden = true;
  bell.append(count);
  const user = el('div', 'user-block');
  const userInfo = el('div');
  userInfo.append(
    el('strong', '', profile?.full_name || 'Account'),
    el('small', '', role === 'admin' ? 'Administrator' : 'Driver'),
  );
  const initials = (profile?.full_name || 'CT')
    .split(' ')
    .map((s) => s[0])
    .slice(0, 2)
    .join('');
  user.append(el('span', 'avatar', initials), userInfo);
  right.append(live, bell, user);
  header.append(left, right);
  const drawer = el('dialog', 'drawer');
  drawer.id = 'nav-drawer';
  drawer.setAttribute('aria-label', 'Navigation');
  document.body.append(drawer);
  drawer.addEventListener('close', () => {
    document.body.prepend(sidebar);
    document.body.classList.remove('locked');
    menu.setAttribute('aria-expanded', 'false');
    menu.focus();
  });
  drawer.addEventListener('click', (e) => {
    if (e.target === drawer) drawer.close();
  });
  window.matchMedia('(min-width: 801px)').addEventListener('change', (e) => {
    if (e.matches && drawer.open) drawer.close();
  });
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
}
export async function notifications(profile) {
  if (!profile) return;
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
