import { test, expect } from '../../playwright/fixtures';

test('gallery index lists all stories', async ({ page }) => {
  await page.goto('/playwright/gallery/index.html');
  await page.locator('#story-root[data-story-loaded]').waitFor();
  await expect(page.getByRole('link', { name: 'components/Button/Primary' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'components/UserCard/Default' })).toBeVisible();
});

test('story id suffix resolution works', async ({ mount }) => {
  const component = await mount('Button/Primary');
  await expect(component.getByRole('button')).toHaveText('Submit');
});

test('renders a single-file-component story by path', async ({ mount }) => {
  const component = await mount('components/Card');
  await component.getByRole('button').click();
  await expect(component.getByTestId('sfc-clicks')).toHaveText('1');
});

test('unknown story fails with the list of known stories', async ({ mount }) => {
  await expect(mount('components/DoesNotExist/Nope')).rejects.toThrow(/not found[\s\S]*components\/Button\/Primary/);
});
