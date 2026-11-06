import { startPage } from '../../app.js';
import { setupDriverAccounts } from './drivers.js';

const context = await startPage();
if (context) await setupDriverAccounts();
