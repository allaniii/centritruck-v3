import { $, el, button, fillForm, handleForm, tabs, toast, details } from './ui.js';
import { one, command } from '../services/api.js';
import { changePassword } from '../services/account.js';
import { date, dateTime, errorMessage } from '../utils/format.js';

export async function setupAccount(context) {
  const profile = context.profile;
  const nameForm = $('#profile-form');
  const preferences = $('#preferences-form');
  const password = $('#password-form');
  let savedName;
  const selectHash = () => {
    const tab = [...document.querySelectorAll('[data-tab]')].find(node => node.dataset.tab === location.hash.slice(1));
    if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
  };
  tabs(value => history.replaceState(null, '', `#${value}`));
  selectHash();
  window.addEventListener('hashchange', selectHash);
  fillForm(nameForm, profile);
  details($('#account-identity'), [['Role', profile.role === 'admin' ? 'Administrator' : 'Driver'], ['Account created', dateTime(profile.created_at)]]);
  $('#access-description').textContent = profile.role === 'admin'
    ? 'Administrators manage the fleet, driver accounts, dispatch schedules and maintenance, review cancellation requests, and view operational reports. Personal notification settings affect only your account.'
    : 'Drivers can view their assigned work, record attendance, update eligible deliveries, submit maintenance reports, and request cancellation. Administrators manage assignments, license details and cancellation decisions.';
  $('#administration-link').hidden = profile.role !== 'admin';
  handleForm(nameForm, async (data, key) => {
    const full_name = data.full_name.trim();
    await command('profile', { full_name }, key);
    savedName = full_name;
  }, () => {
    profile.full_name = savedName;
    if (nameForm.elements.full_name.value.trim() === savedName) nameForm.elements.full_name.value = savedName;
    const heading = document.querySelector('.user-info strong');
    if (heading) heading.textContent = profile.full_name;
    const avatar = document.querySelector('.profile-toggle .avatar');
    if (avatar) avatar.textContent = profile.full_name.split(/\s+/).slice(0, 2).map(name => name[0]).join('');
    toast('Profile updated.', false, 'success');
  }, { notifySuccess: false });
  handleForm(preferences, (data, key) => command('profile', { maintenance: data.maintenance, dispatch: data.dispatch, reports: data.reports }, key), () => {
    toast('Notification preferences updated.', false, 'success');
  }, { notifySuccess: false });
  handleForm(password, data => changePassword(profile, data), () => {
    password.reset();
    for (const input of password.querySelectorAll('[data-password-input]')) input.type = 'password';
    for (const toggle of password.querySelectorAll('[data-password-toggle]')) {
      toggle.textContent = 'Show'; toggle.setAttribute('aria-pressed', 'false');
      toggle.setAttribute('aria-label', `Show ${document.getElementById(toggle.dataset.passwordToggle).dataset.passwordLabel}`);
    }
    toast('Password changed successfully.', false, 'success');
  }, { notifySuccess: false });
  password.querySelectorAll('[data-password-toggle]').forEach(toggle => {
    toggle.onclick = () => {
      const input = document.getElementById(toggle.dataset.passwordToggle);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Hide' : 'Show';
      toggle.setAttribute('aria-pressed', String(show));
      toggle.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${input.dataset.passwordLabel}`);
    };
  });
  const loadPreferences = async () => {
    $('#preference-fields').disabled = true;
    const status = $('#preferences-status');
    status.textContent = 'Loading notification preferences…';
    try {
      const prefs = await one('notification_preferences', 'profile_id', profile.id);
      fillForm(preferences, prefs || { maintenance: true, dispatch: true, reports: true });
      $('#preference-fields').disabled = false;
      status.replaceChildren();
    } catch (error) {
      status.replaceChildren(el('p', '', errorMessage(error)), button('Retry loading preferences', loadPreferences));
    }
  };
  const loadDriver = async () => {
    if (profile.role !== 'driver') return;
    $('#driver-account').hidden = false;
    const target = $('#driver-account-details');
    try {
      const driver = await one('driver_overview', 'id', profile.id);
      if (!driver) throw new Error('Driver details are unavailable. Contact your administrator.');
      details(target, [['Phone', driver.phone || 'Not provided'], ['License number', driver.license_number || 'Not provided'], ['License expiry', date(driver.license_expiry)], ['Assigned truck', driver.truck_code ? `${driver.truck_code} · ${driver.plate}` : 'Unassigned']]);
    } catch (error) { target.replaceChildren(el('p', '', errorMessage(error)), button('Retry driver details', loadDriver)); }
  };
  await Promise.all([loadPreferences(), loadDriver()]);
}
