/**
 * Pulse Framework - Web Components Type Definitions
 * @module pulse-js-framework/runtime/element
 */

/** Constructors accepted as prop types */
export type ElementPropType =
  | StringConstructor
  | NumberConstructor
  | BooleanConstructor
  | ObjectConstructor
  | ArrayConstructor;

export interface ElementPropSpec {
  type?: ElementPropType;
  default?: unknown;
  /** Attribute name (default: kebab-case of the prop); false for property only */
  attribute?: string | false;
  /** Write property changes back to the attribute */
  reflect?: boolean;
}

/** name -> type, default value, or full spec; or a list of string props */
export type ElementProps = string[] | Record<string, ElementPropType | ElementPropSpec | string | number | boolean | null | unknown[]>;

/** Context passed to the render function of an element */
export interface ElementRenderContext {
  /** Reactive prop getters (`name$`), read them with useProp(props, 'name') */
  props: Record<string, () => unknown>;
  /** Slots: native <slot> elements in shadow DOM, light DOM children otherwise */
  slots: Record<string, () => Node | Node[]>;
  /** The custom element instance */
  host: HTMLElement;
  /** Dispatch a bubbling, composed CustomEvent from the host */
  emit(name: string, detail?: unknown): void;
}

export type ElementRenderResult = Node | Node[] | string | null | undefined | false;

/** Compiled Pulse component (from a .pulse file) */
export interface CompiledComponent {
  render(options?: { props?: Record<string, unknown>; slots?: Record<string, () => unknown> }): unknown;
  /** Per-instance factory, present on @element components */
  __setup?: () => (options?: unknown) => unknown;
  tag?: string;
  styles?: string;
}

export interface DefineElementOptions {
  props?: ElementProps;
  /** CSS adopted in the shadow root */
  styles?: string;
  /** Shadow DOM mode (default 'open'); false renders in light DOM */
  shadow?: boolean | 'open' | 'closed';
  /** Registry (default: window.customElements) */
  registry?: CustomElementRegistry;
}

/**
 * Define a custom element backed by a Pulse component.
 * Returns undefined where custom elements are unavailable (e.g. SSR).
 */
export declare function defineElement(
  tagName: string,
  component: ((context: ElementRenderContext) => ElementRenderResult) | CompiledComponent,
  options?: DefineElementOptions
): CustomElementConstructor | undefined;

/** Whether a string is a valid custom element name */
export declare function isValidElementName(name: string): boolean;

declare const _default: {
  defineElement: typeof defineElement;
  isValidElementName: typeof isValidElementName;
};

export default _default;
