/**
 * Usage checks for pulse-js-framework/runtime/element.
 */

import { useProp } from 'pulse-js-framework/runtime/pulse';
import { defineElement, isValidElementName } from 'pulse-js-framework/runtime/element';
import { defineElement as fromRuntime } from 'pulse-js-framework/runtime';

const Greeting: CustomElementConstructor | undefined = defineElement('x-greeting', ({ props, emit, host, slots }) => {
  const name = useProp(props, 'name', 'world');
  const button = document.createElement('button');
  button.textContent = `Hello ${String(name.get())} from ${host.tagName}`;
  button.onclick = () => emit('greet', { name: name.get() });
  return [button, slots.default()].flat();
}, {
  props: { name: String, count: 0, open: { type: Boolean, reflect: true }, tags: { type: Array, default: [] } },
  styles: 'button { font: inherit }',
  shadow: 'open'
});
void Greeting;

declare const Compiled: { render(): unknown; __setup(): () => unknown; tag: string; styles: string };
fromRuntime(Compiled.tag, Compiled, { props: ['label'], shadow: false });

const valid: boolean = isValidElementName('my-app');
void valid;
