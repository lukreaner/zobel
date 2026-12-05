import type { Page } from '@playwright/test';

import { expect, test, SIGNED_OUT } from './fixtures/test';
import { COLD_BOOT_TIMEOUT } from './pages/AppShell';

/**
 * Zobel's welcome after the first start (`src/lib/zobel/welcome`) and Settings → "New in Zobel"
 * (`src/lib/zobel/ZobelFeatures.svelte`), on a phone. With `ZOBEL_SHOTS=<directory>` it also
 * saves screenshots of each step.
 */
test.use({
  storageState: SIGNED_OUT,
  hasTouch: true,
  viewport: { width: 412, height: 915 },
  zobelDefaults: true,
  zobelWelcome: true,
});
test.setTimeout(300_000);

const SHOTS = process.env.ZOBEL_SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test('the welcome sets up what Zobel adds, once', async ({ page, freshLogin }) => {
  await freshLogin();
  const welcome = page.getByRole('dialog', { name: 'Welcome to Zobel' });
  await expect(welcome.getByRole('heading', { name: 'How should Zobel look?' })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  const root = page.locator('html');

  // The look: the messenger look is chosen already, with its menu floating at the bottom.
  const looks = welcome.getByRole('radiogroup', { name: 'Look' });
  await expect(looks.getByRole('radio', { name: /^Messenger/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await welcome.getByRole('radio', { name: /^At the top/ }).click();
  await expect(root).toHaveAttribute('data-zobel-list-menu', 'top');
  // The menu's three choices each keep their words inside their card on a phone, in a line or
  // two, not squeezed into a narrow column of one word a line (as with three side by side).
  const squeezed = await welcome.locator('.option-card').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const box = card.getBoundingClientRect();
      return [...card.querySelectorAll<HTMLElement>('.option-card-label, .option-card-hint')]
        .filter((part) => {
          const text = part.getBoundingClientRect();
          const lines = text.height / Number.parseFloat(getComputedStyle(part).lineHeight);
          return text.right > box.right + 0.5 || lines > 2.5;
        })
        .map((part) => part.textContent);
    })
  );
  expect(squeezed).toEqual([]);
  await looks.getByRole('radio', { name: /^Sable/ }).click();
  await expect(root).toHaveAttribute('data-zobel-look', 'sable');
  await expect(welcome.getByRole('radio', { name: /^At the top/ })).toBeHidden();
  await looks.getByRole('radio', { name: /^Messenger/ }).click();
  await expect(root).toHaveAttribute('data-zobel-look', 'messenger');
  await shot(page, 'welcome-1-look');
  await welcome.getByRole('button', { name: 'Continue' }).click();

  // Motion: how strongly messages swing goes away with the motion.
  await expect(welcome.getByRole('heading', { name: 'How should Zobel move?' })).toBeVisible();
  await welcome.getByRole('radio', { name: 'Strong' }).click();
  await expect(welcome.getByRole('radio', { name: 'Strong' })).toBeChecked();
  const motion = welcome.getByRole('switch', { name: 'Motion and touch feedback like an app' });
  await expect(motion).toBeChecked();
  await motion.click();
  await expect(motion).not.toBeChecked();
  await expect(welcome.getByRole('radio', { name: 'Strong' })).toBeHidden();
  await motion.click();
  await shot(page, 'welcome-2-motion');
  await welcome.getByRole('button', { name: 'Continue' }).click();

  // Chats: Zobel's own choices, off at first.
  await expect(welcome.getByRole('heading', { name: 'A few things for your chats' })).toBeVisible();
  const byHand = welcome.getByRole('switch', { name: 'Mark chats as read by hand' });
  await expect(byHand).not.toBeChecked();
  await byHand.click();
  await expect(byHand).toBeChecked();
  await shot(page, 'welcome-3-chats');
  await welcome.getByRole('button', { name: 'Continue' }).click();

  // Done, and on to everything new.
  await expect(welcome.getByRole('heading', { name: 'All set!' })).toBeVisible();
  await shot(page, 'welcome-4-done');
  await welcome.getByRole('button', { name: 'See everything new' }).click();
  await expect(welcome).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/zobel$/);
  await expect(page.getByRole('heading', { name: 'What Zobel adds to Sable' })).toBeVisible();
  // What came with the newest release is marked as new, whichever release that is, and comes
  // first in its group; what came long ago is not.
  const fresh = page.locator('.feature:has(.feature-new)');
  await expect(fresh.first().locator('.feature-new')).toHaveText('New');
  await expect(page.locator('#zobel-feature-voiceToText .feature-new')).toHaveCount(0);
  await expect(page.locator('#zobel-feature-messengerLook .feature-new')).toHaveCount(0);
  const firstOfGroups = await page
    .locator('ul.features')
    .evaluateAll((groups) =>
      groups.map((group) => group.querySelector('.feature')?.querySelector('.feature-new') !== null)
    );
  expect(firstOfGroups.some(Boolean)).toBe(true);
  await shot(page, 'features-top');
  await page.locator('#zobel-feature-voiceToText').scrollIntoViewIfNeeded();
  await shot(page, 'features-middle');

  // What the welcome chose is what the settings show.
  await page.goto('/settings/privacy');
  await expect(page.getByRole('switch', { name: 'Mark chats as read by hand' })).toBeChecked({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await page.goto('/settings/appearance');
  await expect(
    page
      .getByRole('radiogroup', { name: 'Look' })
      .getByRole('radio', { name: 'Messenger', exact: true })
  ).toBeChecked({ timeout: COLD_BOOT_TIMEOUT });

  // It does not come back by itself, but can be asked for.
  await page.goto('/settings/zobel');
  await expect(page.getByRole('heading', { name: 'What Zobel adds to Sable' })).toBeVisible({
    timeout: COLD_BOOT_TIMEOUT,
  });
  await expect(welcome).toBeHidden();
  await page.getByRole('button', { name: 'Show the setup again' }).click();
  await expect(welcome.getByRole('heading', { name: 'How should Zobel look?' })).toBeVisible();
  await welcome.getByRole('button', { name: 'Skip' }).click();
  await expect(welcome).toBeHidden();
});

test.describe('once welcomed', () => {
  test.use({ zobelWelcome: false });

  test('"New in Zobel" leads to the setting of a feature and lights it up', async ({
    page,
    freshLogin,
  }) => {
    await freshLogin();
    await expect(page.getByRole('dialog', { name: 'Welcome to Zobel' })).toBeHidden();
    await page.goto('/settings');
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: 'New in Zobel' })
      .click({ timeout: COLD_BOOT_TIMEOUT });
    await expect(page).toHaveURL(/\/settings\/zobel$/);

    const feature = page.locator('#zobel-feature-manualReadReceipts');
    await expect(
      feature.getByRole('heading', { name: 'Mark chats as read by hand' })
    ).toBeVisible();
    await feature.getByRole('link', { name: 'Mark chats as read by hand' }).click();
    await expect(page).toHaveURL(/\/settings\/privacy\?focus=manual-read-receipts$/);
    const row = page.locator('#manual-read-receipts');
    await expect(row).toBeInViewport();
    await expect(row).toHaveClass(/highlighted/);
    await shot(page, 'features-link-target');

    // Back leads to the list of what is new.
    await page.goBack();
    await expect(page).toHaveURL(/\/settings\/zobel$/);
    // A feature without a setting has no link; one of a whole page links to it.
    await expect(page.locator('#zobel-feature-splitView').getByRole('link')).toHaveCount(0);
    await page.locator('#zobel-feature-voiceToText').getByRole('link', { name: 'AI' }).click();
    await expect(page).toHaveURL(/\/settings\/ai$/);
  });
});
