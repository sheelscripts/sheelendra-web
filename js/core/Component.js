/**
 * Abstract base for progressive enhancements of server-rendered markup.
 *
 * A component wraps one existing root element. Listeners registered through
 * listen() share an AbortController, so destroy() detaches all of them.
 */
export class Component {
  #root;
  #lifetime = new AbortController();

  /** @param {HTMLElement} root */
  constructor(root) {
    if (new.target === Component) {
      throw new TypeError('Component is abstract; extend it instead.');
    }

    this.#root = root;
  }

  /** @returns {HTMLElement} */
  get root() {
    return this.#root;
  }

  /** Signal that aborts when the component is destroyed. */
  get signal() {
    return this.#lifetime.signal;
  }

  /** Adds an event listener that is removed automatically on destroy(). */
  listen(target, type, handler, options = {}) {
    target.addEventListener(type, handler, { ...options, signal: this.signal });
  }

  destroy() {
    this.#lifetime.abort();
  }
}
