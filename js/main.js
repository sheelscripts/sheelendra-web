import { SoundEngine } from './core/SoundEngine.js';
import { ThemeManager } from './core/ThemeManager.js';
import { CopyEmailButton } from './components/CopyEmailButton.js';
import { ThemeToggle } from './components/ThemeToggle.js';

const theme = new ThemeManager();
const sound = new SoundEngine();

/**
 * Maps data-component names in the markup to their enhancement. The warehouse
 * simulation is only on the home page, so it is loaded on demand.
 */
const registry = {
  'theme-toggle': (el) => new ThemeToggle(el, theme),
  'copy-email': (el) => new CopyEmailButton(el),
  'warehouse-floor': async (el) => {
    const { WarehouseFloor } = await import('./simulation/WarehouseFloor.js');
    return new WarehouseFloor(el);
  },
};

const mounted = await Promise.all(
  [...document.querySelectorAll('[data-component]')].map((el) => registry[el.dataset.component]?.(el)),
);

const themeToggle = mounted.find((component) => component instanceof ThemeToggle);

// Press T anywhere (outside form fields) to switch theme.
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input:not([type="radio"]), textarea, select, [contenteditable]');
  if (event.key.toLowerCase() !== 't' || event.metaKey || event.ctrlKey || event.altKey || typing) {
    return;
  }

  sound.play('theme');
  themeToggle?.toggle();
});

// Tactile click on links and buttons; the project filter clicks on change.
document.addEventListener('click', (event) => {
  const target = event.target.closest('a, button');
  if (target) {
    sound.play(target.matches('a') ? 'nav' : target.matches('.theme-toggle') ? 'theme' : 'default');
  }
});

document.addEventListener('change', (event) => {
  if (event.target.matches('.filter-tab input')) {
    sound.play();
  }
});

for (const el of document.querySelectorAll('[data-current-year]')) {
  el.textContent = new Date().getFullYear();
}
