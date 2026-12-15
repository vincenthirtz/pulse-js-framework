/**
 * Usage checks for pulse-js-framework/runtime/suspense.
 */

import { pulse } from 'pulse-js-framework/runtime/pulse';
import { createResource, Suspense, startTransition, createTransition } from 'pulse-js-framework/runtime/suspense';
import type { Resource, ResourceState } from 'pulse-js-framework/runtime/suspense';

interface User { id: number; name: string }

const userId = pulse<number | null>(1);
const user: Resource<User> = createResource(userId, async (id: number, { signal }): Promise<User> => {
  const response = await fetch(`/api/users/${id}`, { signal });
  return response.json() as Promise<User>;
}, { key: 'user' });

const name: string | undefined = user.read()?.name;
const state: ResourceState = user.state.get();
const loading: boolean = user.loading.get();
user.mutate(current => ({ id: current?.id ?? 0, name: 'Ada' }));
void user.refetch().then(u => u?.name);
void [name, state, loading];

const config = createResource(() => ({ theme: 'dark' }), { initialValue: { theme: 'light' }, fetchInitial: false });
const theme: string | undefined = config.value.get()?.theme;
void theme;

const view: DocumentFragment = Suspense({
  fallback: () => 'Loading...',
  error: (err, retry) => {
    retry();
    return String(err);
  }
}, () => document.createElement('div'));
void view;

const tabs = createTransition();
const pending: boolean = tabs.isPending.get();
void tabs.start(() => userId.set(2)).then(() => undefined);
void startTransition(() => userId.set(3));
void pending;
