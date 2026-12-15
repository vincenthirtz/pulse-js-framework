/**
 * Usage checks for pulse-js-framework/runtime/interop and the protocol
 * methods of Pulse.
 */

import { pulse, computed } from 'pulse-js-framework/runtime/pulse';
import {
  toObservable,
  fromObservable,
  toStore,
  fromStore,
  toAsyncIterable,
  fromAsyncIterable,
  fromEvent,
  fromSignal
} from 'pulse-js-framework/runtime/interop';
import type { ExternalPulse, ObservableLike } from 'pulse-js-framework/runtime/interop';

const count = pulse(1);

// Protocol methods on every pulse
const sub = count['@@observable']().subscribe(v => {
  const n: number = v;
  void n;
});
sub.unsubscribe();
const closed: boolean = sub.closed;
void closed;

async function iterate(): Promise<number> {
  for await (const value of count) return value;
  return 0;
}
void iterate;

// Observables
const sum = toObservable(() => count.get() + 1);
sum.subscribe({ next: (v: number) => void v });

declare const ticks: ObservableLike<number>;
const lastTick: ExternalPulse<number> = fromObservable(ticks, 0);
const maybeTick: ExternalPulse<number | undefined> = fromObservable(ticks);
const failed: unknown = lastTick.error.get();
const finished: boolean = lastTick.done.get();
lastTick.dispose();
void [maybeTick, failed, finished];

// Stores
const store = toStore(count);
const unsubscribe: () => void = store.subscribe((v: number) => void v);
store.set?.(2);
unsubscribe();
const fromSvelte: ExternalPulse<string> = fromStore({ subscribe: (run: (v: string) => void) => { run('x'); return () => {}; } });
void fromSvelte;
void toStore(computed(() => count.get() * 2));

// Async iterables
async function* names(): AsyncGenerator<string> { yield 'a'; }
const latestName: ExternalPulse<string> = fromAsyncIterable(names(), '');
const iterable: AsyncIterable<number> = toAsyncIterable(count, { signal: AbortSignal.timeout(1000) });
void [latestName, iterable];

// Events
const width: ExternalPulse<number> = fromEvent(new EventTarget(), 'resize', { map: () => 1024, initial: 0 });
void width;

// TC39 signals
declare const state: { get(): boolean };
const mirrored: ExternalPulse<boolean> = fromSignal(state);
void mirrored;
