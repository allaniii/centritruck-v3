import { startPage } from '../../app.js';
import { setupAccount } from '../../components/account.js';
import { mountMfaEnrollment } from '../../components/admin-mfa.js';
import { $ } from '../../components/ui.js';
import { appUrl } from '../../config.js';

if (new URLSearchParams(location.search).get('mfa') === 'setup') {
  location.replace(appUrl('admin/account.html#security'));
} else {
  const context = await startPage();
  if (context) await Promise.all([setupAccount(context), mountMfaEnrollment($('#mfa-enrollment'))]);
}
