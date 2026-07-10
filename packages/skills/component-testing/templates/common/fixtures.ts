import { test as base, expect, type Locator } from '@playwright/test';

// Path of the gallery page on the dev server. With the standalone
// gallery server (playwright/vite.config.ts), change this to '/'.
const galleryUrl = '/playwright/gallery/index.html';

export interface MountOptions {
  /** Optional per-test arguments, passed to the story as an `args` prop. Prefer story variants. */
  args?: unknown;
}

export const test = base.extend<{
  mount: (storyId: string, options?: MountOptions) => Promise<Locator>;
}>({
  mount: async ({ page }, use) => {
    await use(async (storyId, options = {}) => {
      const params = new URLSearchParams({ story: storyId });
      if (options.args !== undefined)
        params.set('args', JSON.stringify(options.args));
      // Fresh navigation per mount keeps tests fully isolated.
      await page.goto(`${galleryUrl}?${params}`);
      await page.locator('#story-root[data-story-loaded], #story-root[data-story-error]').first().waitFor();
      const root = page.locator('#story-root');
      if (await root.getAttribute('data-story-error') !== null)
        throw new Error(`Story "${storyId}" failed to render:\n${await root.innerText()}`);
      return root;
    });
  },
});

export { expect };
