import { Component } from '../core/Component.js';

/**
 * Header button that flips the theme. Icon and label swap in CSS
 * (.only-dark / .only-light); this class keeps the accessible name in sync.
 */
export class ThemeToggle extends Component {
  #theme;

  /**
   * @param {HTMLButtonElement} root
   * @param {import('../core/ThemeManager.js').ThemeManager} theme
   */
  constructor(root, theme) {
    super(root);
    this.#theme = theme;

    this.listen(root, 'click', () => this.toggle());
    this.listen(theme, 'change', () => this.#syncLabel());
    this.#syncLabel();
  }

  /** Switches theme with the wipe growing out of this button. */
  toggle() {
    const box = this.root.getBoundingClientRect();
    this.#theme.toggle({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  #syncLabel() {
    const next = this.#theme.mode === 'dark' ? 'light' : 'dark';
    this.root.setAttribute('aria-label', `Switch to ${next} theme`);
  }
}
