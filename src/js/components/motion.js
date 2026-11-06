import { animate } from 'motion/mini';

export function enter(node, distance = 6) {
  if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Animations never control visibility or application state.
  return animate(node, { opacity: [0.5, 1], transform: [`translateY(${distance}px)`, 'translateY(0px)'] },
    { duration: 0.24, ease: [0.2, 0.7, 0.2, 1] });
}
