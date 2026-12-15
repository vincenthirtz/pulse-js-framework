/**
 * Usage checks for pulse-js-framework/runtime/sync.
 */

import { pulse } from 'pulse-js-framework/runtime/pulse';
import { createStore } from 'pulse-js-framework/runtime/store';
import { syncTabs, createOfflineQueue, optimistic } from 'pulse-js-framework/runtime/sync';
import type { OfflineQueue, SyncTabsHandle } from 'pulse-js-framework/runtime/sync';

const cart = createStore({ items: [] as string[], coupon: '' });
const handle: SyncTabsHandle = syncTabs(cart, { channel: 'cart', exclude: ['coupon'] });
const supported: boolean = handle.supported;
handle.dispose();
syncTabs(pulse(0), { channel: 'counter', BroadcastChannel: null });
void supported;

const queue: OfflineQueue = createOfflineQueue({
  online: pulse(true),
  maxAttempts: 3,
  handlers: { saveCart: async (items: string[]) => fetch('/api/cart', { method: 'PUT', body: JSON.stringify(items) }) },
  onError: (error, item) => console.warn(item.name, error)
});
void queue.enqueue('saveCart', ['a'], { key: 'cart' });
const waiting: number = queue.size.get();
const lastError: string | undefined = queue.failed.get()[0]?.error;
void [waiting, lastError];

const likes = pulse(1);
const saved: Promise<Response> = optimistic(likes, n => n + 1, value => fetch(`/api/likes/${value}`));
void saved;
void optimistic(cart, state => ({ items: [...state.items, 'b'] }), state => queue.enqueue('saveCart', state.items), {
  onRollback: ({ conflicts }) => console.warn(conflicts.join())
});
