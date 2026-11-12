import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { deliveryStack } from '../src/js/components/delivery-stack.js';

const trips = length => Array.from({ length }, (_, index) => ({
  id: String(index), code: `DSP-${index}`, status: 'Scheduled', pickup: 'Pickup',
  destination: `Destination ${index}`, starts_at: '2026-11-12T07:00:00Z', ends_at: '2026-11-12T09:00:00Z',
}));
function setup(rows) {
  const { document, window } = parseHTML('<div id="stack"></div>');
  Object.assign(globalThis, { document, window, Node: window.Node });
  const target = document.querySelector('#stack');
  const selected = [];
  const stack = deliveryStack(target, id => { selected.push(id); stack.update(rows, id); });
  stack.update(rows, rows[0]?.id);
  return { target, stack, selected, window };
}
test('stack cycles in both directions, preserves delivery numbering, and locks during confirmation', () => {
  const { target, stack, selected } = setup(trips(2));
  const [previous, next] = target.querySelectorAll('.delivery-stack-controls button');
  next.click();
  assert.equal(target.querySelector('.delivery-number').textContent, 'Delivery #2');
  assert.match(target.querySelector('.delivery-stack-peek').textContent, /Delivery #1/);
  next.click();
  assert.equal(target.querySelector('.delivery-number').textContent, 'Delivery #1');
  previous.click();
  assert.deepEqual(selected, ['1', '0', '1']);
  stack.setLocked(true);
  next.click();
  assert.equal(selected.length, 3);
  assert.equal(next.disabled, true);
});
test('large queues mount only three layers and ten searchable results at once', () => {
  const { target, window } = setup(trips(250));
  assert.equal(target.querySelectorAll('.delivery-stack-front, .delivery-stack-peek').length, 3);
  assert.match(target.querySelector('.delivery-queue-count').textContent, /250 outstanding deliveries · Viewing 1 of 250/);
  assert.equal(target.firstElementChild.className, 'delivery-queue-count');
  assert.match(target.querySelector('[data-depth="1"]').textContent, /Delivery #2/);
  assert.match(target.querySelector('[data-depth="2"]').textContent, /Delivery #3/);
  const all = target.querySelector('details.delivery-queue');
  all.open = true;
  all.dispatchEvent(new window.Event('toggle'));
  assert.equal(target.querySelectorAll('.delivery-queue-item').length, 10);
  const search = target.querySelector('input');
  search.value = 'Destination 249';
  search.dispatchEvent(new window.Event('input'));
  assert.equal(target.querySelectorAll('.delivery-queue-item').length, 1);
  target.querySelector('.delivery-queue-item').click();
  assert.equal(target.querySelector('.delivery-number').textContent, 'Delivery #250');
  assert.match(target.querySelector('.delivery-queue-count').textContent, /Viewing 250 of 250/);
});
test('exposed queued cards select later deliveries without duplicating two-card queues', () => {
  const { target, selected } = setup(trips(3));
  target.querySelector('[data-depth="2"]').click();
  assert.deepEqual(selected, ['2']);
  target.querySelector('[data-depth="1"]').click();
  assert.deepEqual(selected, ['2', '0']);
  const two = setup(trips(2));
  assert.equal(two.target.querySelectorAll('.delivery-stack-peek').length, 1);
  two.target.querySelector('.delivery-stack-peek').click();
  assert.deepEqual(two.selected, ['1']);
});
test('advancing a four-card queue moves every following card forward and wraps the old head to the tail', () => {
  const { target } = setup(trips(4));
  const visible = () => [target.querySelector('.delivery-stack-front').dataset.cardId,
    ...[1, 2].map(depth => target.querySelector(`[data-depth="${depth}"]`).dataset.cardId)];
  const next = target.querySelector('.delivery-stack-controls button:last-child');
  assert.deepEqual(visible(), ['0', '1', '2']);
  for (const expected of [['1', '2', '3'], ['2', '3', '0'], ['3', '0', '1'], ['0', '1', '2']]) {
    next.click();
    assert.deepEqual(visible(), expected);
  }
});
test('queue animation moves existing tiles into their new positions and sends the actual front card behind', async () => {
  const { target, window } = setup(trips(3));
  const movements = [];
  const prototype = window.HTMLElement.prototype;
  const originalAnimate = prototype.animate;
  const originalRect = prototype.getBoundingClientRect;
  prototype.animate = function(frames) { movements.push({ node: this, frames }); return { finished: Promise.resolve() }; };
  prototype.getBoundingClientRect = function() { const depth = Number(this.dataset.depth || 0); return { left: depth * 80, top: 24 - depth * 12 }; };
  try {
    const originalFront = target.querySelector('.delivery-stack-front');
    target.querySelector('.delivery-stack-controls button:last-child').click();
    assert.equal(target.querySelector('.delivery-stack-outgoing'), originalFront);
    assert.equal(originalFront.getAttribute('aria-hidden'), 'true');
    const newFrontMotion = movements.find(motion => motion.node.dataset.cardId === '1');
    assert.equal(newFrontMotion.frames[0].transform, 'translate(80px, -12px)');
    const followingMotion = movements.find(motion => motion.node.dataset.cardId === '2');
    assert.equal(followingMotion.frames[0].transform, 'translate(80px, -12px)');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(target.querySelector('.delivery-stack-outgoing'), null);
  } finally {
    if (originalAnimate) prototype.animate = originalAnimate; else delete prototype.animate;
    prototype.getBoundingClientRect = originalRect;
  }
});
test('empty and single-card queues have no cycling actions; swipes ignore vertical scrolling', () => {
  let view = setup([]);
  assert.match(view.target.textContent, /No outstanding deliveries/);
  view = setup(trips(1));
  assert.equal(view.target.querySelector('.delivery-stack-controls button').disabled, true);
  view = setup(trips(3));
  const stage = view.target.querySelector('.delivery-stack-stage');
  const pointer = (type, x, y) => {
    const event = new view.window.Event(type);
    Object.assign(event, { clientX: x, clientY: y, pointerId: 1, isPrimary: true });
    stage.dispatchEvent(event);
  };
  pointer('pointerdown', 250, 40); pointer('pointerup', 150, 200);
  assert.equal(view.selected.length, 0);
  pointer('pointerdown', 250, 40); pointer('pointerup', 150, 45);
  assert.deepEqual(view.selected, ['1']);
});
