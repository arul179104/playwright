# Vue setup

Follow the setup workflow in `SKILL.md`, using `templates/vue/`. This page covers Vue-specific details.

## Files

- `playwright/gallery/index.html` — from `templates/vue/index.html`.
- `playwright/gallery/main.ts` — from `templates/vue/main.ts`. Requires Vue 3.
- Stories: `src/**/*.story.{ts,js,vue}`.

## Two ways to write stories

**Render-function stories** (`Button.story.ts`) — several scenarios per file, one named export each; see `templates/vue/Button.story.ts`. Uses `defineComponent` + `h()`, no SFC compilation involved.

**Single-file-component stories** (`Button.primary.story.vue`) — one story per file, full template syntax:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import Button from './Button.vue';
const clicks = ref(0);
</script>

<template>
  <Button title="Submit" @click="clicks++" />
  <output data-testid="click-count">{{ clicks }}</output>
</template>
```

An SFC story is addressed by its path without the extension: `mount('components/Button.primary')`. Prefer SFC stories when the scenario needs slots or non-trivial templates.

## Global plugins

Apps that rely on plugins (Pinia, vue-router, i18n) should wrap components with a decorator story helper that creates a fresh instance per story:

```ts
// src/stories/decorators.ts
import { defineComponent, h, type Component } from 'vue';
import { createPinia } from 'pinia';

export function withStore(story: Component) {
  return defineComponent(() => {
    const pinia = createPinia();
    return () => h(story, { pinia });
  });
}
```

For plugins that must be installed on the app instance (`app.use(...)`), add them in `playwright/gallery/main.ts` right after `createApp(host)` — that is the equivalent of the app's own bootstrap.

## CSS

Import global stylesheets in `playwright/gallery/main.ts` (`import '../../src/assets/main.css'`) or link them from `index.html`, mirroring the app's entry point. Scoped styles in `.vue` components need no setup.

## Typechecking

`.story.vue` files typecheck via `vue-tsc` like any SFC. For `.story.ts` files nothing special is needed.
