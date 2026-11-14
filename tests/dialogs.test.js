import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { showDialog, initDialogs } from '../src/js/components/ui.js';

test('notification-style dialogs dismiss on backdrop clicks and taps without closing on content or drag-out', () => {
  const { document, window } = parseHTML('<html><body><button id="bell">Notifications</button></body></html>');
  Object.assign(globalThis, { document, window, CustomEvent: window.CustomEvent });
  initDialogs(); // Record summaries are created after initial page setup.
  const dialog = document.createElement('dialog');
  dialog.innerHTML = '<div><button>Inside</button></div>';
  document.body.append(dialog);
  dialog.getBoundingClientRect = () => ({ left: 100, right: 500, top: 100, bottom: 500 });
  let closes = 0;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { closes++; dialog.open = false; dialog.dispatchEvent(new window.Event('close')); };
  const send = (type, target, x, y) => {
    const event = new window.Event(type, { bubbles: true });
    Object.assign(event, { clientX: x, clientY: y });
    target.dispatchEvent(event);
  };
  const open = () => showDialog(dialog, { dismissOnBackdrop: true });
  open();
  send('pointerdown', dialog.querySelector('button'), 200, 200);
  send('click', dialog.querySelector('button'), 200, 200);
  assert.equal(dialog.open, true);
  send('pointerdown', dialog, 150, 150);
  send('click', dialog, 150, 150);
  assert.equal(dialog.open, true, 'blank space within the popup is not the backdrop');
  send('pointerdown', dialog.querySelector('button'), 200, 200);
  send('click', dialog, 50, 50);
  assert.equal(dialog.open, true, 'dragging from inside must not dismiss');
  send('pointerdown', dialog, 50, 50);
  send('click', dialog, 50, 50);
  assert.equal(dialog.open, false);
  assert.equal(closes, 1);
  open();
  send('pointerdown', dialog, 600, 600);
  send('click', dialog, 600, 600);
  assert.equal(closes, 2, 'reopening must not register duplicate listeners');
  open();
  initDialogs();
  send('pointerdown', dialog, 50, 50);
  send('click', dialog, 50, 50);
  assert.equal(closes, 3, 'page initialization and open-time setup share a single backdrop handler');
});
