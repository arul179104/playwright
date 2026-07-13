---
name: playwright-component-testing
description: Set up component testing with Playwright using a story gallery — scaffold stories, a gallery dev page and a mount fixture, no dedicated component-testing runtime. Use when asked to test React or Vue components in isolation with Playwright, or to migrate off @playwright/experimental-ct-react / -vue.
---

# Component Testing with Playwright

Test components with regular Playwright e2e tests against a small **story gallery** page hosted by the app's own dev server. No extra test runner, bundler integration or npm packages are required.

## Concept

- A **story** is a tiny wrapper component that embeds the component under test in one specific scenario: hard-coded props, mock data, providers, recorded callbacks. Stories live next to the component in `*.story.tsx` (or `.ts`/`.jsx`/`.js`/`.vue`) files; each named export is one story.
- The **gallery** is a single page (`playwright/gallery/index.html` + `main.tsx`) that discovers all story files with `import.meta.glob` and renders the story named by the `?story=<id>` URL parameter. Without the parameter it renders a browsable index of all stories.
- Tests are plain Playwright tests. A **`mount` fixture** navigates to a story's URL, waits for it to render, and returns a `Locator` for the story root — so specs read just like the old component tests.

Everything the component needs must be set up *inside the story* (it runs in the browser); everything the test asserts must be observable *through the page* (DOM, URL, network). There is no marshalling of props or callbacks between test and browser.

## Setup workflow

1. **Detect the framework and bundler.** React vs Vue decides which templates to use. Then:
   - **App runs on Vite** (has `vite.config.*`): the gallery is served by the existing dev server at `/playwright/gallery/index.html` — Vite serves any `.html` file under the project root, the app's plugins/aliases/CSS apply automatically, and `vite build` ignores it. No extra server needed.
   - **Anything else** (Next.js, webpack, no dev server): copy `templates/common/vite.config.ts` to `playwright/vite.config.ts` — a standalone Vite server whose root is the gallery directory. Requires `vite` and the framework plugin as devDependencies.
2. **Copy the gallery**: `templates/<react|vue>/index.html` and `main.tsx` (Vue: `main.ts`) into `<project>/playwright/gallery/`. Adjust the `import.meta.glob` pattern in `main.*` if components do not live under `src/`. Import the app's global CSS into `index.html` or `main.*` the same way the app's own entry does.
3. **Copy the fixture**: `templates/common/fixtures.ts` into `<project>/playwright/fixtures.ts`. If using the standalone gallery server, change `galleryUrl` to `'/'`.
4. **Configure Playwright** — add to `playwright.config.ts`:

   ```ts
   projects: [
     {
       name: 'components',
       testDir: './tests/components',
       use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5173' },
     },
   ],
   webServer: {
     command: 'npm run dev',                                       // or: npx vite --config playwright/vite.config.ts
     url: 'http://localhost:5173/playwright/gallery/index.html',   // standalone server: http://localhost:3100/
     reuseExistingServer: !process.env.CI,
   },
   ```

   Match the port to the dev server. If the config already has projects/webServer, merge instead of replacing.
5. **Write a first story** next to an existing component, modeled on `templates/<react|vue>/Button.story.*`.
6. **Write a first spec**, modeled on `templates/react/button.spec.ts`, importing `test`/`expect` from the fixtures file.
7. **Run**: `npx playwright test --project=components`. Open `http://localhost:5173/playwright/gallery/index.html` in a browser to eyeball all stories.

## Conventions

- Story id: path under `src/` without the `.story.*` extension, plus the export name — `src/components/Button.story.tsx` export `Primary` → `components/Button/Primary`. Any unique suffix works too: `mount('Button/Primary')`. A `.story.vue` single-file component is one story, addressable by its path alone (its `default` export).
- One export per scenario. Prefer a new story export over parameterizing an existing one — stories are greppable, reviewable documentation of component states.
- Wire callbacks inside the story and record their effect into the DOM (e.g. `<output data-testid="...">`), then assert with locators. See `references/patterns.md`.
- Each `mount()` performs a fresh navigation, so tests are fully isolated; multiple mounts in one test are fine.

## Decision points

- **Monorepos / non-`src` layouts**: change the glob in `main.*` and the `baseId` prefix stripping to match.
- **Global providers** (theme, i18n, store, router): create a shared `decorator` helper next to the gallery and wrap components in stories; see `references/react.md` / `references/vue.md`.
- **Network**: mock with `page.route()` in the test, or start MSW inside a story; see `references/patterns.md`.
- **Viewport, color scheme, locale**: standard Playwright — `test.use({ viewport, colorScheme, locale })`.

## References

- `references/react.md` — React walkthrough: providers, StrictMode, CSS.
- `references/vue.md` — Vue walkthrough: `.story.ts` and `.story.vue` stories, plugins.
- `references/patterns.md` — callbacks and events, per-test args, network mocking, visual testing.
- `references/migration.md` — migrating from `@playwright/experimental-ct-react` / `-vue`.
