import { el } from './components/ui.js';
import { errorMessage } from './utils/format.js';
import { enter } from './components/motion.js';

const pages = import.meta.glob('./pages/**/*.js');
const entry = document.querySelector('script[data-entry]').dataset.entry;
try {
  if (!pages[entry]) throw new Error('Page could not be loaded. Please reload.');
  await pages[entry]();
} catch (error) {
  const notice = el('div', 'callout error-box', errorMessage(error));
  notice.setAttribute('role', 'alert');
  document.querySelector('#main')?.prepend(notice);
} finally {
  document.body.removeAttribute('data-loading');
  document.querySelector('#page-loading')?.remove();
  enter(document.querySelector('#main'));
}
