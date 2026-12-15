/**
 * Usage checks for the router's View Transitions integration.
 */

import { pulse } from 'pulse-js-framework/runtime/pulse';
import { createRouter, viewTransitionName } from 'pulse-js-framework/runtime/router';
import type { NavigationDirection } from 'pulse-js-framework/runtime/router';

const router = createRouter({
  routes: {},
  viewTransitions: {
    types: ({ to, direction }) => [direction === 'back' ? 'slide-right' : 'slide-left', `to-${to.path}`],
    respectReducedMotion: true
  },
  transition: { duration: 200 }
});
createRouter({ viewTransitions: true });

void router.navigate('/about', { viewTransition: false });
const running: ViewTransition | null = router.viewTransition.get();
void running;

const direction: NavigationDirection = 'replace';
void direction;

const img: HTMLImageElement = viewTransitionName(document.createElement('img'), 'hero');
viewTransitionName(document.createElement('div'), pulse<string | null>('card-1'));
viewTransitionName(document.createElement('div'), () => null);
void img;
