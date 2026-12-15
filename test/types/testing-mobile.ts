/**
 * Usage checks for pulse-js-framework/testing and pulse-js-framework/mobile.
 */

import {
  setupTestDOM,
  renderPulse,
  trackEffect,
  assertSignal,
  assertSignalDeep,
  spy,
  sleep,
  waitFor,
  mockStorage,
  createTestContext,
  flushEffects,
  fireEvent
} from 'pulse-js-framework/testing';
import type { EffectTracker, Spy, TestContextLike } from 'pulse-js-framework/testing';
import type { EnhancedMockAdapter, MockElement } from 'pulse-js-framework/runtime/dom-adapter';
import { pulse, batch } from 'pulse-js-framework/runtime';
import { el } from 'pulse-js-framework/runtime';
import 'pulse-js-framework/mobile';
import type { PulseMobileBridge, MobileDeviceInfo } from 'pulse-js-framework/mobile';

declare const t: TestContextLike;

// ---------------------------------------------------------------------------
// testing
// ---------------------------------------------------------------------------

const { adapter, cleanup } = setupTestDOM(t);
adapter.createElement('div');
cleanup();
const enhanced: EnhancedMockAdapter = setupTestDOM({ enhanced: true }).adapter;
void enhanced;

const name = pulse('World');
const view = renderPulse(() => el('h1', () => `Hello ${name.get()}`), t);
const heading: MockElement = view.getByText(/Hello/);
const maybe: MockElement | null = view.queryByText('missing');
const items: MockElement[] = view.getAll('li');
view.rerender(() => el('p', 'Bye'));
view.unmount();
void maybe;
void items;

const count = pulse(0);
const tracker: EffectTracker<number> = trackEffect(() => count.get(), { id: 'count' });
batch(() => count.set(5));
flushEffects();
assertSignal(count, 5);
assertSignalDeep(pulse({ a: [1] }), { a: [1] }, 'deep');
void tracker.waitForRun(2, 500).then(() => tracker.values[1]);
tracker.dispose();

const onClick = spy((event: { type: string }) => event.type.length);
const fixed: Spy<[number], string> = spy<[number], string>().mockReturnValue('x');
fixed(1);
const clicked: boolean = fireEvent.click(heading);
fireEvent(heading, 'keydown', { key: 'Enter' });
const lastArgs = onClick.lastCall()?.args[0].type;
void clicked;
void lastArgs;
void (onClick.callCount === 1 && fixed.calledWith(1));

const storage = mockStorage({ initial: { theme: 'dark' } });
storage.install('sessionStorage');
const theme: string | null = storage.storage.getItem('theme');
void theme;
void storage.getItemSpy.calls.length;
storage.uninstall();

const ctx = createTestContext('isolated');
const local = ctx.pulse(1);
const doubled = ctx.computed(() => local.get() * 2);
const stop = ctx.effect(() => { void doubled.get(); });
stop();
ctx.dispose();

void sleep(10);
void waitFor(async () => count.peek() === 5, { timeout: 100, interval: 5 });

// @ts-expect-error assertSignal expects a value of the signal's type
assertSignal(count, 'five');

// ---------------------------------------------------------------------------
// mobile (globals installed by the bridge script)
// ---------------------------------------------------------------------------

const bridge: PulseMobileBridge = window.PulseMobile;
async function useBridge(): Promise<void> {
  if (bridge.platform === 'android') await bridge.App.exit();
  await PulseMobile.Storage.setObject('user', { id: 1 });
  const user = await PulseMobile.Storage.getObject<{ id: number }>('user');
  const keys: string[] = await PulseMobile.Storage.keys();
  const info: MobileDeviceInfo = await PulseMobile.Device.getInfo();
  const online: boolean = (await PulseMobile.Device.getNetworkStatus()).connected;
  PulseMobile.Device.onNetworkChange((status) => console.log(status.connected, status.type));
  await PulseMobile.UI.showToast('Saved', true);
  await PulseMobile.Clipboard.copy(await PulseMobile.Clipboard.read());
  PulseMobile.App.onBackButton((event) => event.preventDefault());
  void [user?.id, keys, info.platform, online];
}
void useBridge();
window.initPulseNative();

// @ts-expect-error vibrate takes a duration in milliseconds
void PulseMobile.UI.vibrate('long');
