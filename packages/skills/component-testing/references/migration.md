# Migrating from @playwright/experimental-ct-react / -vue

The CT packages mounted JSX from the test over a serialization boundary. The gallery pattern moves that setup into story files that run natively in the browser. Migration is mechanical: every distinct `mount(...)` call site becomes a story export.

## Concept mapping

| `@playwright/experimental-ct-*` | Gallery pattern |
|---|---|
| `mount(<Button title="…" />)` | Story export `Primary = () => <Button title="…" />` + `mount('Button/Primary')` |
| Props from the test | Hard-coded in the story; `args` option for genuinely parametric cases |
| Callback props (`onClick={spy}`) | Wire the callback in the story, record into the DOM or `window.__events`, assert with locators (`references/patterns.md`) |
| `component.update(<Button … />)` | Separate story per state, or a story with in-page controls that switch state |
| `component.unmount()` | Story with a toggle that unmounts the subtree; assert after clicking |
| `hooksConfig` + `beforeMount`/`afterMount` in `playwright/index.ts` | Providers wrapped in the story or a shared decorator helper (`references/react.md` / `vue.md`) |
| `router` fixture / MSW handlers | `page.route()` in the test, or MSW `setupWorker` started inside the story |
| `playwright/index.html` (styles, fonts, theme) | `playwright/gallery/index.html` |
| `ctViteConfig` | The gallery runs through the app's own Vite config; for a standalone gallery server, edit `playwright/vite.config.ts` |
| `ctPort` | The dev server port in `webServer` + `baseURL` |
| `ctTemplateDir` | The `playwright/gallery/` directory location |
| `defineConfig` from `@playwright/experimental-ct-react` | Plain `defineConfig` from `@playwright/test` |

## Steps

1. Set up the gallery, fixture and config per `SKILL.md` (keep the old CT project running while migrating).
2. For each CT spec file, collect the distinct `mount(<…/>)` calls and turn each into a named story export next to the component. Test-specific data stays inline in the story; shared mock data can move to a `fixtures`/`mocks` module imported by stories.
3. Rewrite specs: import `test`/`expect` from `playwright/fixtures.ts`, replace `mount(<X …/>)` with `mount('X/StoryName')`. Assertions on the returned locator usually survive unchanged.
4. Replace callback-spy assertions (`expect(spy).toHaveBeenCalled…`) with DOM/`window.__events` assertions per `references/patterns.md`.
5. Port `beforeMount` hooks into a decorator used by the affected stories.
6. Delete the CT project from `playwright.config.ts`, remove `@playwright/experimental-ct-*` from dependencies, delete `playwright/index.html`/`index.ts*` once all specs are migrated.

## Before / after

```tsx
// Before (CT)
import { test, expect } from '@playwright/experimental-ct-react';
import { Button } from '../src/components/Button';

test('click', async ({ mount }) => {
  const messages: string[] = [];
  const component = await mount(<Button title="Submit" onClick={data => messages.push(data)} />);
  await component.click();
  expect(messages).toEqual(['hello']);
});
```

```tsx
// After: src/components/Button.story.tsx
export const RecordsClickData = () => {
  const [messages, setMessages] = useState<string[]>([]);
  return <>
    <Button title="Submit" onClick={data => setMessages(m => [...m, data])} />
    <output data-testid="messages">{messages.join(',')}</output>
  </>;
};
```

```ts
// After: tests/components/button.spec.ts
import { test, expect } from '../../playwright/fixtures';

test('click', async ({ mount, page }) => {
  const component = await mount('components/Button/RecordsClickData');
  await component.getByRole('button').click();
  await expect(page.getByTestId('messages')).toHaveText('hello');
});
```
