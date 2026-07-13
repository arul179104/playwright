import { test, expect } from '../../playwright/fixtures';

test('shows user data from the mocked network', async ({ mount, page }) => {
  await page.route('**/api/user/1', route => route.fulfill({ json: { name: 'Test User' } }));
  const component = await mount('components/UserCard/Default');
  await expect(component).toContainText('Name: Test User');
});

test('passes args to a parametric story', async ({ mount, page }) => {
  await page.route('**/api/user/42', route => route.fulfill({ json: { name: 'Number 42' } }));
  const component = await mount('components/UserCard/WithArgs', { args: { userId: 42 } });
  await expect(component).toContainText('Name: Number 42');
});
