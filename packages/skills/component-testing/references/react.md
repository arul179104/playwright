# React setup

Follow the setup workflow in `SKILL.md`, using `templates/react/`. This page covers React-specific details.

## Files

- `playwright/gallery/index.html` — from `templates/react/index.html`.
- `playwright/gallery/main.tsx` — from `templates/react/main.tsx`. Requires `react` and `react-dom` 18+ (uses `createRoot`).
- Stories: `src/**/*.story.tsx` (the glob also picks up `.story.jsx`).

## StrictMode

The gallery wraps stories in `<React.StrictMode>` to match how most apps render. In development builds StrictMode intentionally double-invokes render functions and effects. This matters for stories that record events with counters set in effects — recording via state updates from event handlers (like the `CountsClicks` template story) is unaffected. If a story misbehaves under StrictMode, that is usually a real finding about the component; only remove the wrapper from `main.tsx` if the app itself does not use StrictMode.

## Global providers

If components require context (theme, store, i18n, router), create one shared decorator and use it in stories, so each story states its scenario and nothing more:

```tsx
// src/stories/decorators.tsx
import { ThemeProvider } from '../theme';
import { MemoryRouter } from 'react-router-dom';

export function AppScaffold({ children, route = '/' }: { children: React.ReactNode, route?: string }) {
  return (
    <ThemeProvider theme="light">
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </ThemeProvider>
  );
}
```

```tsx
// src/components/ProfilePage.story.tsx
export const LoggedIn = () => (
  <AppScaffold route="/profile/42">
    <ProfilePage user={{ id: 42, name: 'Test User' }} />
  </AppScaffold>
);
```

Do not build the decorator into `main.tsx` — keeping it in story files makes the wrapping visible and lets stories opt out.

## CSS

- Global stylesheets: import them in `playwright/gallery/main.tsx` (`import '../../src/index.css'`) or link them from `index.html`, mirroring the app's own entry point.
- Tailwind: importing the app's main CSS file is enough — the gallery runs through the app's Vite config, so the Tailwind plugin processes story files like any other source. If content scanning is path-based, make sure `*.story.tsx` files are covered.
- CSS modules and component-level imports need no extra setup.

## Data fetching

Components that fetch on mount work fine — mock the network with `page.route()` in the test (see `references/patterns.md`). For libraries with client objects (React Query, Apollo), create the client inside the story or decorator so each navigation starts fresh.
