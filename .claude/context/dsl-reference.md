# DSL Reference - Complete syntax reference for .pulse files.

## Structure

```pulse
@page PageName          // or @component ComponentName
import Button from './Button.pulse'

state { count: 0 }
view { ... }
style { ... }
```

## Blocks

| Block | Purpose |
|-------|---------|
| `@page Name` | Top-level page component |
| `@component Name` | Reusable component |
| `@element "x-name"` | Also compile to a Web Component (see below) |
| `state { }` | Reactive state variables |
| `view { }` | DOM structure |
| `style { }` | Scoped CSS (auto-scoped, supports SASS/LESS/Stylus) |

## View Syntax

### Elements

```pulse
div                          // <div>
.container                   // <div class="container">
#main                        // <div id="main">
button.btn.primary           // <button class="btn primary">
input[type=text]             // <input type="text">
```

### Dynamic Attributes

```pulse
input[type=text][value={username}] @input(username = event.target.value)
div[class={isActive ? "active" : "inactive"}]
button[disabled={loading}] "Submit"
```

### Text Content

```pulse
h1 "Hello World"             // Static
h1 "Count: {count}"          // Interpolation
p "Hello, {user.name}!"      // Nested access
span "{formatDate(date)}"    // Function call
```

## Directives

### Events

```pulse
button @click(count++) "+"
button @click(handleSubmit()) "Submit"
input @input(query = event.target.value)
form @submit(event.preventDefault(); handleSubmit())
button @click(event.stopPropagation(); doSomething())
```

The `event` object is always available in handlers.

### Conditionals

```pulse
@if(loading) { .spinner }
@if(user) { "Welcome, {user.name}" } @else { "Please log in" }
```

### Lists

```pulse
@for (item of items) { li "{item.name}" }
@each (item in items) key(item.id) { li "{item.name}" }   // optional key function
```

### Data Binding

```pulse
input[type=text] @model(username)     // Two-way binding (binds the state pulse)
input @model(form.address.city)       // A path inside a state object (updated immutably)
input @model.lazy.trim.number(age)    // Modifiers: on change, trimmed, stored as a number
button @bind(disabled, loading)       // Attribute binding
div @bind(class, isActive ? "active" : "")
```

### Generic Events

```pulse
input @on(input, handleInput)
form @on(submit, handleSubmit)
```

## Accessibility Directives

| Directive | Purpose | Compiles to |
|-----------|---------|-------------|
| `@a11y(role=dialog, label="...", modal=true)` | Set ARIA attributes | `el('div[role=dialog][aria-label=...][aria-modal=true]')` |
| `@live(polite)` | Live region (waits) | `el('div[aria-live=polite][aria-atomic=true]')` |
| `@live(assertive)` | Live region (interrupts) | `el('div[aria-live=assertive][aria-atomic=true]')` |
| `@focusTrap` | Trap keyboard focus | `trapFocus(el, {})` |
| `@focusTrap(autoFocus=true, returnFocus=true)` | Trap with options | `trapFocus(el, { autoFocus: true, returnFocus: true })` |
| `@srOnly` | Screen reader only | `srOnly(content)` |

```pulse
.modal @a11y(role=dialog, label="Confirm") @focusTrap(returnFocus=true) {
  span @srOnly "Dialog content"
  .status @live(polite) { "Status: {status}" }
}
```

## Web Components (@element)

```pulse
@page Counter
@element "x-counter"     // lowercase with a hyphen (checked at compile time: INVALID_ELEMENT_NAME)

props { label: "Count", step: 1 }
state { count: 0 }
actions { increment() { count = count + step } }
view { button @click(increment()) "{label}: {count}" slot }
style { button { padding: 8px } }
```

Compiles to a module that registers `<x-counter label="Clicks" step="2">` with `defineElement()`:
- state, actions and view are wrapped in a per-instance `__setup()`: each element, and each `render()` call, has its own state (without `@element`, state stays module-level, shared)
- props become observed attributes (camelCase -> kebab-case) and properties, typed from their defaults (Number, Boolean, String, Object/Array as JSON)
- open Shadow DOM, the style block adopted in the shadow root (not injected in `<head>`); `slot` / `slot "name"` are native `<slot>`s
- `init()` runs once per instance; registration is a no-op without `customElements` (SSR)
- the export also carries `__setup`, `tag` and `styles`

Runtime API (also re-exported by `pulse-js-framework/runtime`):

```javascript
import { defineElement, isValidElementName } from 'pulse-js-framework/runtime/element';

defineElement('x-greeting', ({ props, slots, host, emit }) => {
  const name = useProp(props, 'name', 'world');
  return el('button', { onclick: () => emit('greet', name.get()) }, text(() => `Hello ${name.get()}`));
}, {
  props: { name: String, count: 0, open: { type: Boolean, reflect: true }, tags: { type: Array, default: [] } },
  styles: 'button { font: inherit }',
  shadow: 'open'            // 'closed', or false for light DOM (children projected into slots)
});
// emit() dispatches bubbling, composed CustomEvents. Renders once per instance (on first connect).
// Redefining a tag keeps the first definition. Returns undefined without customElements.
```

## Islands (@island)

Partial hydration: on a server-rendered page, only the components marked as islands load JavaScript.

```pulse
view {
  main {
    h1 "Static title"                        // HTML only, no JS
    Counter(start=5) @island                 // hydrates on load
    Comments(postId=id) @island(visible)     // when scrolled into view
    Chat @island(idle)                       // when the browser is idle
    Menu @island("(max-width: 800px)")       // when the media query matches
    Footer @island(none)                     // server HTML only
  }
}
```

Compiles to `island('Counter', Counter, { start: 5 }, { hydrate: 'load' })`. Strategies: `load` (default), `idle`, `visible`, `none`, or a media query string. Islands take props, not slot content (`INVALID_ISLAND_STRATEGY` for an unknown strategy).

During SSR the island renders inside `<pulse-island data-island="Counter" data-hydrate="load" data-props='{"start":5}' style="display:contents">`; props must be JSON-serializable (functions and `name$` getters are dropped). Rendered client-side (SPA), the island is already interactive. Client entry:

```javascript
import { hydrateIslands } from 'pulse-js-framework/runtime/islands';

const { hydrated, dispose } = hydrateIslands({
  components: {
    Counter: () => import('./components/Counter.js'),   // lazy: default or named export
    Menu: MenuComponent                                   // or a component / ({ props }) => Node
  },
  rootMargin: '200px',                                    // 'visible' margin
  onError: (err, element) => console.error(err)
});
```

## Imports

```pulse
import Button from './Button.pulse'           // Default
import { Header, Footer } from './layout.pulse' // Named
import * as Icons from './icons.pulse'          // Namespace
```

## Slots

```pulse
// Definition
@component Card
view {
  .card {
    slot "header"           // Named slot
    slot                    // Default slot
    slot { "Fallback" }     // Default with fallback content
  }
}

// Usage
Card {
  @slot(header) { h2 "Title" }
  p "Default slot content"
}
```

## Router Block

```pulse
router {
  mode: "hash"              // "hash" or "history"
  base: "/app"

  routes {
    "/": HomePage
    "/users": UsersPage
    "/users/:id": UserDetailPage
    "/admin/*": AdminPage
  }

  beforeEach(to, from) {
    if (!store.isAuthenticated && to.meta.requiresAuth) { return "/login" }
  }
}
```

### Router Directives

```pulse
@link("/path") "Link Text"    // Navigation link
@outlet                        // Route content placeholder
@navigate("/path")             // Programmatic navigation
@back                          // Go back
@forward                       // Go forward
```

## Store Block

```pulse
store {
  state {
    user: null
    theme: "dark"
  }
  getters {
    isAuthenticated() { return this.user !== null }
  }
  actions {
    login(userData) { this.user = userData }
    toggleTheme() { this.theme = this.theme === "dark" ? "light" : "dark" }
  }
  persist: true
  storageKey: "my-app-state"
}
```

**Note:** In getters/actions: `this.x` → `store.x.get()`, `this.x = y` → `store.x.set(y)`.

## Expressions

```pulse
"Count: {count}"                              // Interpolation
@if(count > 0 && user.isAdmin)                // Operators
"{count === 1 ? 'item' : 'items'}"            // Ternary
```

## Comments

```pulse
// Single line comment
/* Multi-line comment */
```

## Compiler Features

- Error messages with line:column
- Source maps for debugging
- CSS scoping (unique class prefixes)
- Tree shaking (unused code removed)
- TypeScript-compatible output
- CSS preprocessor auto-detection (SASS/LESS/Stylus)
