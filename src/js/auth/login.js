import { $, el, button, handleForm, icon, toast } from '../components/ui.js';
import { configured, appUrl } from '../config.js';
import { requireClient } from '../lib/supabase-client.js';
import { getProfile, signOut } from './session.js';
import { adminMfaState, portalUrl } from './mfa.js';
import { mountMfaChallenge } from '../components/admin-mfa.js';
const form = $('#auth-form');
const reset = document.body.dataset.auth === 'reset';
let destination;
const passwordToggle = $('#password-toggle');
if (passwordToggle) {
  passwordToggle.append(icon('eye'));
  passwordToggle.addEventListener('click', () => {
    const visible = form.elements.password.type === 'password';
    form.elements.password.type = visible ? 'text' : 'password';
    passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    passwordToggle.setAttribute('aria-pressed', String(visible));
    passwordToggle.replaceChildren(icon(visible ? 'eye-off' : 'eye'));
  });
}
$('#show-password')?.addEventListener('change', (e) => {
  form.elements.password.type = e.target.checked ? 'text' : 'password';
});
if (!configured)
  $('.form-message', form).textContent =
    'Setup required: copy .env.example to .env.local, enter your Supabase URL and publishable key, then restart Vite. See README.md.';
handleForm(form, async (data) => {
  const client = requireClient();
  if (reset) {
    const {
      data: { session },
    } = await client.auth.getSession();
    if (!session)
      throw new Error(
        'The recovery link has expired or opened in a different browser. Request a new link from the sign-in page.',
      );
    const profile = await getProfile();
    if (profile?.active && profile.role === 'admin') {
      const state = await adminMfaState(client);
      if (state === 'verify' || state === 'recovery') {
        destination = appUrl('reset-password.html?mfa=verify');
        return;
      }
    }
    const { error } = await client.auth.updateUser({ password: data.password });
    if (error) throw error;
    await client.auth.signOut();
    destination = appUrl('login.html');
  } else {
    const { error } = await client.auth.signInWithPassword({
      email: data.email.trim(),
      password: data.password,
    });
    if (error) throw new Error('Unable to sign in. Check your email and password.');
    const profile = await getProfile();
    if (!profile?.active) {
      await client.auth.signOut();
      throw new Error('Unable to sign in. Contact your administrator.');
    }
    destination = await portalUrl(profile, client);
  }
}, () => {
  location.assign(destination);
}, { notifySuccess: false });

if (configured && new URLSearchParams(location.search).get('mfa') === 'verify') {
  const card = form.closest('.login-card');
  card.dataset.authStep = 'mfa';
  $('h1', card).textContent = reset ? 'Verify your identity' : 'Verify your sign-in';
  form.hidden = true;
  card.querySelectorAll(':scope > p, :scope > .callout, :scope > .recovery').forEach(element => {
    element.hidden = true;
  });
  const panel = el('div', 'mfa-sign-in');
  const challenge = el('div', 'mfa-sign-in-content');
  const status = el('p', 'form-message');
  status.setAttribute('role', 'alert');
  panel.append(
    status,
    challenge,
    button('Use another account', signOut, 'link'),
    el('p', 'muted mfa-sign-in-help', 'Lost access? Contact your CentriTruck account owner.'),
  );
  form.after(panel);
  async function showChallenge() {
    status.textContent = '';
    challenge.replaceChildren(el('p', 'muted', 'Checking your sign-in…'));
    try {
      const client = requireClient();
      const profile = await getProfile();
      if (!profile?.active) return location.replace(appUrl(reset ? 'reset-password.html' : 'login.html'));
      if (profile.role !== 'admin') return location.replace(appUrl(reset ? 'reset-password.html' : 'driver/dashboard.html'));
      const state = await adminMfaState(client);
      const next = appUrl(reset ? 'reset-password.html' : 'admin/dashboard.html');
      if (state === 'on' || state === 'off') return location.replace(next);
      if (state === 'recovery') {
        challenge.replaceChildren(el('p', '', 'Your account requires MFA and has no enrolled authenticator.'));
        return;
      }
      await mountMfaChallenge(challenge, () => location.replace(next), client);
    } catch {
      status.textContent = 'Could not load the authenticator prompt. Try again or sign in again.';
      challenge.replaceChildren(button('Retry', showChallenge));
    }
  }
  void showChallenge();
}
$('#forgot-password').addEventListener('click', async (event) => {
  if (reset) return location.assign(appUrl('login.html'));
  if (!form.elements.email.reportValidity()) return;
  event.currentTarget.disabled = true;
  try {
    const { error } = await requireClient().auth.resetPasswordForEmail(
      form.elements.email.value.trim(),
      { redirectTo: new URL(appUrl('reset-password.html'), location.origin).href },
    );
    if (error) throw new Error('Unable to request recovery right now. Please try again later.');
    toast(
      'If an account exists, a password-reset email will arrive shortly. Open it in this browser.',
    );
  } catch (error) {
    $('.form-message', form).textContent = error.message;
  } finally {
    event.target.disabled = false;
  }
});
