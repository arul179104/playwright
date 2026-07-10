# Testing patterns

Recipes for common component-testing needs. All examples are React; the Vue equivalents differ only in story syntax.

## Callbacks and events

The test cannot receive a callback directly — record the callback's effect inside the story and assert it through the page.

**Visible output (preferred)** — renders state the test can assert with normal locators and that a human can see in the gallery:

```tsx
export const CountsClicks = () => {
  const [clicks, setClicks] = useState(0);
  return <>
    <Button title="Submit" onClick={() => setClicks(c => c + 1)} />
    <output data-testid="click-count">{clicks}</output>
  </>;
};
```

**Event log on window** — for non-visual events or when payloads matter:

```tsx
declare global { interface Window { __events: any[] } }

export const RecordsSelection = () => {
  window.__events = [];
  return <Select options={mockOptions} onChange={value => window.__events.push({ change: value })} />;
};
```

```ts
await component.getByRole('option', { name: 'Two' }).click();
await expect.poll(() => page.evaluate(() => window.__events)).toEqual([{ change: 'two' }]);
```

## Per-test arguments

Prefer one story export per scenario. When a scenario is genuinely parametric (e.g. a boundary-value sweep), `mount` can pass JSON-serializable args; the gallery hands them to the story as an `args` prop:

```tsx
export const WithArgs = ({ args }: { args?: { title: string } }) =>
  <Button title={args?.title ?? 'Default'} />;
```

```ts
const component = await mount('components/Button/WithArgs', { args: { title: 'Hello' } });
```

Args travel through a URL query parameter — keep them small and serializable.

## Network mocking

Standard Playwright routing works — set up routes before mounting:

```ts
test('shows user data', async ({ mount, page }) => {
  await page.route('**/api/user/*', route => route.fulfill({ json: { name: 'Test User' } }));
  const component = await mount('components/UserCard/Default');
  await expect(component).toContainText('Test User');
});
```

For teams already invested in MSW, start a worker inside the story (or a decorator) instead: `setupWorker(...handlers).start()` before rendering. `page.route()` is simpler and needs no extra dependency.

## Viewport, color scheme, locale, timezone

Standard Playwright configuration applies per test file or block:

```ts
test.use({ viewport: { width: 400, height: 800 }, colorScheme: 'dark', locale: 'de-DE' });
```

Fake time works too: `await page.clock.setFixedTime(new Date('2024-02-02T10:00:00'))` before mounting.

## Visual comparison

```ts
const component = await mount('components/Card/Default');
await expect(component).toHaveScreenshot('card.png');
```

Screenshot the component locator, not the page, to avoid asserting on gallery chrome.

## Multiple states in one test

Each `mount()` navigates fresh, so mounting several stories in one test is cheap and isolated:

```ts
test('button variants', async ({ mount }) => {
  await expect(await mount('Button/Primary')).toHaveScreenshot('primary.png');
  await expect(await mount('Button/Disabled')).toHaveScreenshot('disabled.png');
});
```

There is no `update()` — a story that needs to transition between states should render its own controls (a button that flips a prop) and the test clicks them.

## Debugging stories

Open the gallery index in a browser (`/playwright/gallery/index.html`) to browse all stories, or a story URL directly. Render failures show the error and stack in the page and mark `#story-root` with `data-story-error`, which the `mount` fixture converts into a test failure with the same message.
