/**
 * Usage checks for pulse-js-framework/runtime/islands.
 */

import { island, hydrateIslands, ISLAND_STRATEGIES } from 'pulse-js-framework/runtime/islands';
import type { IslandStrategy, IslandsHandle } from 'pulse-js-framework/runtime/islands';
import { island as fromRuntime } from 'pulse-js-framework/runtime';

const Counter = { render: ({ props }: { props?: Record<string, unknown> } = {}) => document.createTextNode(String(props?.start)) };

const node: Element = island('Counter', Counter, { start: 5 }, { hydrate: 'visible' });
const menu: Element = fromRuntime('Menu', ({ props }) => document.createTextNode(String(props.open)), {}, { hydrate: 'media', media: '(min-width: 800px)' });
void node;
void menu;

const strategy: IslandStrategy = ISLAND_STRATEGIES[0];
void strategy;

const handle: IslandsHandle = hydrateIslands({
  components: {
    Counter: () => import('pulse-js-framework/runtime/islands'),
    Inline: Counter,
    Render: ({ props }) => document.createTextNode(String(props.label))
  },
  root: document,
  rootMargin: '100px',
  onHydrate: (element, name) => element.setAttribute('data-name', name),
  onError: (error, element) => element.setAttribute('data-error', error.message)
});
void handle.hydrated.then(() => handle.islands.length);
void handle.hydrate(handle.islands[0]);
handle.dispose();

// @ts-expect-error unknown strategy
island('X', Counter, {}, { hydrate: 'hover' });
