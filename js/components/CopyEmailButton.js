import { Component } from '../core/Component.js';

/**
 * Copies the address in data-email to the clipboard and shows a check icon
 * for two seconds. Falls back to opening the mail client if copying fails.
 */
export class CopyEmailButton extends Component {
  static #RESET_MS = 2000;

  #email;
  #idleLabel;
  #resetTimer = 0;

  /** @param {HTMLButtonElement} root */
  constructor(root) {
    super(root);
    this.#email = root.dataset.email;
    this.#idleLabel = root.getAttribute('aria-label');

    this.listen(root, 'click', () => this.#copy());
  }

  async #copy() {
    try {
      await navigator.clipboard.writeText(this.#email);
    } catch {
      location.href = `mailto:${this.#email}`;
      return;
    }

    this.#setCopied(true);
    clearTimeout(this.#resetTimer);
    this.#resetTimer = setTimeout(() => this.#setCopied(false), CopyEmailButton.#RESET_MS);
  }

  #setCopied(copied) {
    const label = copied ? 'Email copied' : this.#idleLabel;
    this.root.toggleAttribute('data-copied', copied);
    this.root.setAttribute('aria-label', label);
    this.root.title = copied ? label : this.#email;
  }

  destroy() {
    clearTimeout(this.#resetTimer);
    super.destroy();
  }
}
