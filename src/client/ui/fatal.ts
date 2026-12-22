import { GAME_TITLE } from '../../shared/config.ts';
import { pot } from './art.ts';
import { h } from './dom.ts';

/** Replaces everything with a plain message. For when the game cannot run at all. */
export function showFatal(message: string) {
  document.querySelector('.fatal')?.remove();
  document.querySelector('#boot')?.remove();
  const again = h('button', { class: 'tag glazed', type: 'button', onclick: () => location.reload() }, h('span', { class: 'tag-name' }, 'Try again'));
  document.body.append(h('section', { class: 'fatal screen', 'data-screen': 'fatal', role: 'alertdialog', 'aria-label': `${GAME_TITLE} could not start` },
    h('div', { class: 'packet small brick' },
      h('header', { class: 'band' }, h('h1', {}, 'It will not start'), pot('#d9a02b')),
      h('div', { class: 'inside' }, h('p', { class: 'lead' }, message), again))));
  again.focus({ preventScroll: true });
}

function webglWorks() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch { return false; }
}

let running = false;
/** Called once the game is drawing. Errors after this are not start-up failures. */
export const markRunning = () => { running = true; };

/** Turns an error during start-up into a message instead of a blank page. */
export function watchStart() {
  window.addEventListener('error', () => {
    if (running) return;
    running = true;
    showFatal(webglWorks()
      ? 'Something broke while the mountain was being built. Your saved climb is safe. Trying again usually helps.'
      : 'This game draws in 3D and your browser has that switched off. Turn on hardware acceleration in the browser settings, or open this page in a current Chrome, Edge, Firefox or Safari.');
  });
}
