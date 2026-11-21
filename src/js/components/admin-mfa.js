import { el, button } from './ui.js';
import { authenticatorFactors, disableAdministratorMfa, verifyAuthenticator } from '../auth/mfa.js';
import { requireClient } from '../lib/supabase-client.js';

function codeForm(getFactor, onVerified, client, { onCancel, submitLabel = 'Verify code' } = {}) {
  const form = el('form', 'stack');
  const fields = el('fieldset', 'stack mfa-code-fields');
  const label = el('label', '', 'Six-digit authenticator code');
  const input = el('input');
  input.name = 'code';
  input.inputMode = 'numeric';
  input.autocomplete = 'one-time-code';
  input.required = true;
  input.pattern = '[0-9]{6}';
  input.maxLength = 6;
  label.append(input);
  const status = el('p', 'form-message');
  status.setAttribute('role', 'alert');
  const actions = el('div', 'dialog-footer');
  const submit = el('button', 'button primary', submitLabel);
  submit.type = 'submit';
  actions.append(submit);
  if (onCancel) actions.append(button('Cancel', onCancel));
  fields.append(label, status, actions);
  form.append(fields);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (fields.disabled) return;
    const code = input.value;
    status.textContent = '';
    fields.disabled = true;
    form.setAttribute('aria-busy', 'true');
    try {
      const factorId = getFactor();
      await verifyAuthenticator(factorId, code, client);
      await onVerified(factorId);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      fields.disabled = false;
      form.removeAttribute('aria-busy');
      input.value = '';
      if (status.textContent) input.focus();
    }
  });
  return { form, input, fields };
}

function factorCodeForm(factors, onVerified, client, options) {
  const picker = el('select');
  const { form, input, fields } = codeForm(() => picker.value || factors[0].id, onVerified, client, options);
  if (factors.length > 1) {
    const label = el('label', '', 'Authenticator');
    factors.forEach((factor, index) => {
      const option = el('option', '', factor.friendly_name || `Authenticator ${index + 1}`);
      option.value = factor.id;
      picker.append(option);
    });
    label.append(picker);
    fields.prepend(label);
  }
  return { form, input };
}

export async function mountMfaChallenge(target, onVerified, client = requireClient()) {
  const { totp: factors } = await authenticatorFactors(client);
  if (!factors.length) {
    target.replaceChildren(el('p', '', 'No authenticator is available for this account.'));
    return;
  }
  const { form, input } = factorCodeForm(factors, onVerified, client);
  target.replaceChildren(
    el('p', 'muted', 'Enter the current code from your authenticator app.'),
    form,
  );
  input.focus();
}

export async function mountMfaEnrollment(target, client = requireClient()) {
  const status = el('p', 'muted', 'Checking authenticator setup…');
  status.setAttribute('role', 'status');
  const failure = el('p', 'form-message');
  failure.setAttribute('role', 'alert');
  const setup = el('div', 'stack');
  target.replaceChildren(status, failure, setup);

  async function loadFactors() {
    failure.textContent = '';
    setup.replaceChildren();
    try {
      const { totp } = await authenticatorFactors(client);
      status.textContent = totp.length
        ? `MFA is on. ${totp.length} authenticator${totp.length === 1 ? '' : 's'} verified.`
        : 'MFA is off. Set up an authenticator to add a second step at sign-in.';
      if (totp.length) setup.append(el('p', 'muted', 'Set up a backup on a separate device you can reach if you lose your primary device.'));
      const actions = el('div', 'account-mfa-actions');
      actions.append(button(totp.length ? 'Add backup authenticator' : 'Set up authenticator', start, 'primary'));
      if (totp.length) actions.append(button('Turn off MFA', () => confirmDisable(totp)));
      setup.append(actions);
    } catch {
      status.textContent = 'Could not check your authenticators.';
      setup.append(button('Retry', loadFactors));
    }
  }

  function confirmDisable(factors) {
    failure.textContent = '';
    status.textContent = 'Turn off MFA';
    const { form, input } = factorCodeForm(factors, async factorId => {
      await disableAdministratorMfa(factorId, client);
      await loadFactors();
    }, client, { onCancel: loadFactors, submitLabel: 'Verify and turn off MFA' });
    setup.replaceChildren(el('p', '', 'This removes all your authenticators. Future sign-ins will use your password alone. Enter a code from one of your current authenticators to confirm.'), form);
    input.focus();
  }

  async function start() {
    failure.textContent = '';
    let factors;
    try {
      ({ all: factors } = await authenticatorFactors(client));
    } catch {
      failure.textContent = 'Could not check existing authenticators. Try again.';
      return;
    }
    // Supabase requires unique names, including names on unfinished enrollments.
    const names = new Set(factors.map(factor => factor.friendly_name));
    let number = factors.length + 1;
    while (names.has(`Authenticator ${number}`)) number++;
    const { data, error } = await client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Authenticator ${number}`,
    });
    if (error) {
      const reason = {
        mfa_factor_name_conflict: 'Another authenticator setup started. Try again.',
        too_many_enrolled_mfa_factors: 'This account has reached its authenticator limit. Contact your CentriTruck account owner.',
        insufficient_aal: 'Sign in with an existing authenticator before adding a backup.',
        mfa_totp_enroll_not_enabled: 'Ask your CentriTruck account owner to enable authenticator setup in Supabase.',
        over_request_rate_limit: 'Too many attempts. Wait a moment and try again.',
      }[error.code];
      failure.textContent = reason || 'Could not start authenticator setup. Try again or sign in again if your session expired.';
      return;
    }
    const qr = el('img', 'mfa-qr');
    qr.src = data.totp.qr_code;
    qr.alt = 'Authenticator setup QR code';
    qr.width = 192;
    qr.height = 192;
    const manual = el('details');
    manual.append(el('summary', '', 'Enter the setup key manually'), el('code', 'mfa-key', data.totp.secret));
    const { form, input } = codeForm(() => data.id, loadFactors, client, {
      onCancel: async () => {
        const { error: cancelError } = await client.auth.mfa.unenroll({ factorId: data.id });
        if (cancelError) throw new Error('Could not cancel this setup. Please try again.');
        await loadFactors();
      },
    });
    status.textContent = '';
    setup.replaceChildren(el('p', '', 'Scan this QR code in your authenticator app, then enter the code it generates.'), qr, manual, form);
    input.focus();
  }

  await loadFactors();
}
