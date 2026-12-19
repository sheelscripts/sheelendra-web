/**
 * Abstract base class for every UI view and interactive widget.
 *
 * Encapsulates root element lifecycle, scoped event-listener registration,
 * and automatic cleanup when a component is unmounted.
 */
export abstract class Component<TElement extends HTMLElement = HTMLElement> {
  private root: TElement | null = null;
  private cleanups: Array<() => void> = [];

  /** Returns the mounted root element, throwing if accessed before mount(). */
  public get element(): TElement {
    if (!this.root) {
      throw new Error(`${this.constructor.name} is not mounted yet.`);
    }

    return this.root;
  }

  /** Builds and returns the DOM tree for this component. */
  protected abstract createView(): TElement;

  /** Optional hook executed right after the element is inserted into the DOM. */
  protected onMount(): void {}

  /** Optional hook executed right before the element is detached. */
  protected onUnmount(): void {}

  /** Mounts the component into a parent container and triggers onMount(). */
  public mount(container: HTMLElement): TElement {
    if (!this.root) {
      this.root = this.createView();
    }

    container.appendChild(this.root);
    this.onMount();

    return this.root;
  }

  /** Replaces an existing mount point's contents with this component. */
  public renderInto(container: HTMLElement): TElement {
    container.replaceChildren();
    return this.mount(container);
  }

  /** Registers an event listener that is automatically removed on destroy(). */
  protected listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    event: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions
  ): void;
  protected listen<K extends keyof WindowEventMap>(
    target: Window,
    event: K,
    handler: (ev: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions
  ): void;
  protected listen(
    target: EventTarget,
    event: string,
    handler: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions
  ): void {
    target.addEventListener(event, handler, options);
    this.cleanups.push(() => target.removeEventListener(event, handler, options));
  }

  /** Registers an arbitrary teardown callback executed during destroy(). */
  protected addCleanup(fn: () => void): void {
    this.cleanups.push(fn);
  }

  /** Unmounts the component and frees all registered listeners and resources. */
  public destroy(): void {
    this.onUnmount();

    for (const cleanup of this.cleanups) {
      cleanup();
    }

    this.cleanups = [];

    if (this.root) {
      this.root.remove();
      this.root = null;
    }
  }
}

/**
 * Utility factory for creating strongly-typed DOM elements concisely.
 */
export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: {
    className?: string;
    text?: string;
    attrs?: Record<string, string>;
  } = {},
  children: Array<Node | string | null | undefined> = []
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);

  if (options.className) {
    el.className = options.className;
  }

  if (options.text !== undefined) {
    el.textContent = options.text;
  }

  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      el.setAttribute(key, value);
    }
  }

  for (const child of children) {
    if (child === null || child === undefined) {
      continue;
    }

    el.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  return el;
}
