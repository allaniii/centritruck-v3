import { $, handleForm, icon, toast } from '../components/ui.js';
import { configured, appUrl } from '../config.js';
import { requireClient } from '../lib/supabase-client.js';
import { getProfile } from './session.js';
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
    const { error } = await client.auth.updateUser({ password: data.password });
    if (error) throw error;
    await client.auth.signOut();
    destination = 'login.html';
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
    destination = `${profile.role === 'admin' ? 'admin' : 'driver'}/dashboard.html`;
  }
}, () => {
  location.assign(appUrl(destination));
});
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
