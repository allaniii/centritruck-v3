import { el } from './components/ui.js';
import { errorMessage } from './utils/format.js';
import { enter } from './components/motion.js';
import { enhanceTouchControls } from './components/touch-controls.js';

const pages = import.meta.glob('./pages/**/*.js');
try {
  // Vite replaces module script tags in production; body metadata survives the build.
  const entry = document.body.dataset.entry;
  if (!pages[entry]) throw new Error('Page could not be loaded. Please reload.');
  await pages[entry]();
  enhanceTouchControls();
} catch (error) {
  const notice = el('div', 'callout error-box', errorMessage(error));
  notice.setAttribute('role', 'alert');
  document.querySelector('#main')?.prepend(notice);
} finally {
  document.body.removeAttribute('data-loading');
  document.querySelector('#page-loading')?.remove();
  enter(document.querySelector('#main'));
}
