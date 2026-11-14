import { startPage } from '../../app.js';
import { setupAccount } from '../../components/account.js';
const context = await startPage();
if (context) await setupAccount(context);
