/**
 * Usage checks for el() attributes objects and staticNode().
 */

import { pulse } from 'pulse-js-framework/runtime/pulse';
import { el, staticNode } from 'pulse-js-framework/runtime/dom';

const open = pulse(false);
const link: HTMLElement = el('a', { href: '/docs', onclick: (event: MouseEvent) => event.preventDefault() }, 'Docs');
const button = el('button', { 'aria-expanded': () => String(open.get()), disabled: false, class: () => (open.get() ? 'on' : null) }, 'Menu');
const plain = el('p', 'text', el('span', 'nested'));
void [link, button, plain];

const card = staticNode(() => el('.card', el('h2', 'Title'), el('p', 'Text')));
const copy: HTMLElement = card();
void copy;
