// Example component test. Lives under tests/components/, imports the mount
// fixture from playwright/fixtures.ts.
import { test, expect } from '../../playwright/fixtures';

test('renders primary button', async ({ mount }) => {
  const component = await mount('components/Button/Primary');
  await expect(component.getByRole('button')).toHaveText('Submit');
});

test('disabled button is disabled', async ({ mount }) => {
  const component = await mount('components/Button/Disabled');
  await expect(component.getByRole('button')).toBeDisabled();
});

test('button click fires callback', async ({ mount, page }) => {
  const component = await mount('components/Button/CountsClicks');
  await component.getByRole('button').click();
  await expect(page.getByTestId('click-count')).toHaveText('1');
});
