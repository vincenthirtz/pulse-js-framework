# API Reference: Router, Store & Context

> Load this context file when working on routing, state management, or context API.

### Router (runtime/router.js)

```javascript
import { createRouter, lazy, preload } from 'pulse-js-framework/runtime/router';

const router = createRouter({
  routes: {
    '/': HomePage,
    '/users/:id': UserPage,
    '/files/*path': FilePage,
    // Lazy loading with options
    '/dashboard': lazy(() => import('./Dashboard.js')),
    '/settings': lazy(() => import('./Settings.js'), {
      loading: () => el('.spinner'),
      error: (err) => el('.error', err.message),
      timeout: 5000
    }),
    '/admin': {
      handler: AdminPage,
      meta: { requiresAuth: true },
      beforeEnter: (to, from) => {
        if (!isAuth()) return '/login';
      },
      children: {
        '/users': AdminUsersPage,
        '/settings': SettingsPage
      }
    }
  },
  mode: 'history',  // 'history' (default) or 'hash' for #/path URLs
  base: '',         // Base path prefix for all routes
  scrollBehavior: (to, from, saved) => saved || { x: 0, y: 0 },
  // Scroll persistence (persist positions across sessions)
  persistScroll: true,              // Save scroll positions to sessionStorage
  persistScrollKey: 'my-app-scroll', // Custom storage key (default: 'pulse-router-scroll')
  // Middleware (Koa-style)
  middleware: [
    async (ctx, next) => {
      if (ctx.to.meta.requiresAuth && !isAuth()) {
        return ctx.redirect('/login');
      }
      await next();
    }
  ]
});

// Hash mode (for static hosting without server config)
const hashRouter = createRouter({
  routes: { '/': HomePage, '/about': AboutPage },
  mode: 'hash'  // URLs become /#/, /#/about
});

// Guards
router.beforeEach((to, from) => { /* global guard */ });
router.beforeResolve((to, from) => { /* after per-route guards */ });
router.afterEach((to) => { /* after navigation */ });

// Dynamic middleware
const unsubscribe = router.use(async (ctx, next) => { await next(); });

// ===== Navigation =====

// Basic navigation
router.navigate('/users/123');

// navigate() options
await router.navigate('/search', {
  replace: true,                    // Replace history instead of push (default: false)
  query: { q: 'test', page: 1 },    // Query parameters -> /search?q=test&page=1
  state: { scrollY: 100 }           // History state (accessible via history.state)
});

// Query parameters
router.navigate('/products', { query: { category: 'books', sort: 'price' } });
// URL: /products?category=books&sort=price

// A query string and hash in the path work too; options.query is merged
// on top (null removes a key)
router.navigate('/products?sort=price#list', { query: { page: 2 } });
// URL: /products?sort=price&page=2#list

// The latest navigation wins: an older one still in its guards returns false.
// Redirects (routes and guards) keep the push/replace of the navigation and
// stop after 10 in a row (redirect loop).

// start() navigates to the current URL: redirect routes, aliases and guards
// apply to the first load too. isReady() resolves once it is done.
router.start();
await router.isReady();
// Back/forward also run the guards; a blocked one puts the URL back.

// Accessing route state (all reactive Pulses)
router.path.get();    // '/users/123'
router.params.get();  // { id: '123' }
router.query.get();   // { q: 'test', page: '1' } - values are strings
router.meta.get();    // { requiresAuth: true }

// Check if route is active (segment by segment: '/admin' is not active on '/admin-tools')
router.isActive('/admin');           // true on /admin and /admin/...
router.isActive('/admin', true);     // true only if exact match

// Route context in handlers
const UserPage = (ctx) => {
  const { params, query, path, navigate, router } = ctx;
  console.log(params.id);       // Route param
  console.log(query.tab);       // Query param
  return el('div', `User ${params.id}`);
};

// ===== Programmatic navigation patterns =====

// Navigate with confirmation
async function navigateWithConfirm(path) {
  if (hasUnsavedChanges && !confirm('Discard changes?')) return;
  await router.navigate(path);
}

// Navigate and scroll to element
await router.navigate('/docs#installation');  // Hash in path

// Default scrolling: a new page starts at the top (or at the element its
// hash names), back/forward and the first load restore the saved position.
// Custom scroll behavior
const router = createRouter({
  routes,
  scrollBehavior: (to, from, savedPosition) => {
    if (savedPosition) return savedPosition;     // Back/forward: restore position
    if (to.hash) {                               // Hash: scroll to element
      return { selector: to.hash, behavior: 'smooth' };
    }
    return { x: 0, y: 0 };                       // Default: top
  }
});

// Router outlet - renders current route. Handlers run untracked (a signal
// they read does not re-create the page); an async component that resolves
// after the user left its route is dropped. Async handlers may return a
// module ({ default }) as well as a component.
router.outlet('#app');

// Route error handling
const router = createRouter({
  routes,
  onRouteError: (error, ctx) => {
    console.error('Route error:', error);
    return el('.error-page', error.message);  // Return error UI
  }
});

// Preload components (prefetch on hover, etc.): loads the module, renders nothing
const DashboardLazy = lazy(() => import('./Dashboard.js'));
linkElement.addEventListener('mouseenter', () => preload(DashboardLazy));

// Router links (auto-handle navigation)
const nav = el('nav', [
  router.link('/', 'Home'),
  router.link('/about', 'About'),
  router.link('/users', 'Users', { activeClass: 'nav-active' })
]);
// Ctrl/Cmd/Shift/Alt clicks, middle clicks and target="_blank" are left to
// the browser; the exact current page gets aria-current="page".
```

#### View Transitions (native animated navigation)

```javascript
import { createRouter, viewTransitionName } from 'pulse-js-framework/runtime/router';

const router = createRouter({
  routes,
  viewTransitions: true,  // or { types: ({ to, from, direction }) => ['slide'], respectReducedMotion: true }
});
// Each navigation (navigate, link, back/forward) runs in document.startViewTransition():
// - transition type 'pulse-forward' | 'pulse-back' | 'pulse-replace' (+ custom types),
//   also set as <html data-pulse-navigation="forward|back|replace"> for CSS
// - the update waits for async route components before the new view is captured
// - skipped: unsupported browser, prefers-reduced-motion (unless respectReducedMotion: false),
//   route meta { viewTransition: false }, navigate(path, { viewTransition: false })
// - CSS class transitions (`transition` option) are skipped during a view transition
router.viewTransition.get();  // running ViewTransition or null

// Shared element morph (thumbnail -> detail): same name on both pages
viewTransitionName(el('img.thumb'), `photo-${id}`);   // name may be a pulse or function
```

```css
html:active-view-transition-type(pulse-back) { /* or [data-pulse-navigation=back] */ }
```

### Store (runtime/store.js)

```javascript
import {
  createStore, createActions, createGetters,
  combineStores, createModuleStore,
  usePlugin, loggerPlugin, historyPlugin
} from 'pulse-js-framework/runtime/store';

// Basic store
const store = createStore({ user: null, theme: 'light' });
store.user.get();
store.user.set({ name: 'John' });
store.theme.update(t => t === 'light' ? 'dark' : 'light');

// Store with persistence (localStorage)
const store = createStore(
  { user: null, theme: 'light' },
  {
    persist: true,              // Enable localStorage persistence
    storageKey: 'my-app-store'  // Custom key (default: 'pulse-store')
  }
);

// Store methods
store.$getState();              // Get snapshot of all values (without tracking)
store.$setState({ theme: 'dark', user: { name: 'John' } });  // Batch update
store.$reset();                 // Reset to initial state (nested values too)
store.$subscribe(state => console.log('State changed:', state)); // runs now and on each change
store.$pulses;                  // Access underlying pulse objects

// Nested plain objects: one pulse per property, kept in step with the object
const prefs = createStore({ settings: { theme: 'dark', font: { size: 14 } } });
prefs.settings.font.size.set(16);          // $getState().settings.font.size === 16
prefs.$setState({ settings: { theme: 'light' } }); // replaces: font is now undefined
// The shape follows the initial state: a Date, Map or class instance, or a
// key initialised to null, stays one pulse. Persisted state keeps keys
// added to a nested object since it was saved.

// Actions (bound to store)
const actions = createActions(store, {
  toggleTheme: (store) => store.theme.update(t => t === 'light' ? 'dark' : 'light'),
  login: (store, user) => store.user.set(user),
  logout: (store) => store.user.set(null)
});
actions.toggleTheme();
actions.login({ name: 'John', email: 'john@example.com' });

// Getters (computed values from store)
const getters = createGetters(store, {
  isLoggedIn: (store) => store.user.get() !== null,
  userName: (store) => store.user.get()?.name || 'Guest'
});
getters.isLoggedIn.get();  // true/false (reactive)

// Combine multiple stores
const rootStore = combineStores({
  user: createStore({ name: '', email: '' }),
  settings: createStore({ theme: 'dark', lang: 'en' })
});
rootStore.user.name.get();
rootStore.settings.theme.set('light');

// Module-based store (Vuex-like)
const store = createModuleStore({
  user: {
    state: { name: '', loggedIn: false },
    actions: {
      login: (store, name) => {
        store.name.set(name);
        store.loggedIn.set(true);
      }
    },
    getters: {
      displayName: (store) => store.loggedIn.get() ? store.name.get() : 'Guest'
    }
  },
  cart: {
    state: { items: [] },
    actions: {
      addItem: (store, item) => store.items.update(arr => [...arr, item])
    }
  }
});
store.user.login('John');
store.cart.addItem({ id: 1, name: 'Product' });

// Plugins
usePlugin(store, loggerPlugin);  // Log all state changes to console
usePlugin(store, (s) => historyPlugin(s, 100));  // Undo/redo with 100 history states

// History plugin adds methods
store.$undo();     // Undo last change
store.$redo();     // Redo undone change
store.$canUndo();  // true if undo available
store.$canRedo();  // true if redo available
```

### Context API (runtime/context.js)

```javascript
import {
  createContext, useContext, Provider, Consumer, provideMany,
  useContextSelector, disposeContext, isContext, getContextDepth
} from 'pulse-js-framework/runtime/context';

// Create a context with default value
const ThemeContext = createContext('light');
const UserContext = createContext(null, { displayName: 'UserContext' });

// Provide values to children
Provider(ThemeContext, 'dark', () => {
  const theme = useContext(ThemeContext);
  console.log(theme.get()); // 'dark'
  return MyComponent();
});

// Provide reactive values (pulses)
const themePulse = pulse('dark');
Provider(ThemeContext, themePulse, () => {
  const theme = useContext(ThemeContext);
  // theme updates when themePulse changes
});

// Shorthand syntax
ThemeContext.Provider('dark', () => App());
ThemeContext.Consumer((theme) => el(`div.${theme.get()}`));

// Nested providers (inner overrides outer)
Provider(ThemeContext, 'dark', () => {
  Provider(ThemeContext, 'blue', () => {
    useContext(ThemeContext).get(); // 'blue'
  });
  useContext(ThemeContext).get(); // 'dark'
});

// Provide multiple contexts at once
provideMany([
  [ThemeContext, 'dark'],
  [UserContext, { name: 'John' }],
  [LocaleContext, 'fr']
], () => App());

// Derive from multiple contexts
const effectiveTheme = useContextSelector(
  (theme, user) => user.get()?.preferredTheme || theme.get(),
  ThemeContext,
  UserContext
);

// Cleanup context in tests
disposeContext(ThemeContext);
```

