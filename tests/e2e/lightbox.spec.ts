// The images of a project page open enlarged.
import { expect, test } from '@playwright/test';

const PAGE = '/fr/projets/factorydeck/';

test.describe('enlarged project images', () => {
  test('a click opens the image, the buttons and arrows browse, Escape closes', async ({
    page,
    javaScriptEnabled,
  }) => {
    test.skip(!javaScriptEnabled, 'without JavaScript the image is a plain link');
    await page.goto(PAGE);
    const links = page.locator('a[data-zoom]');
    await expect(links).toHaveCount(3);
    const alts = await links.locator('img').evaluateAll((images) =>
      images.map((i) => (i as HTMLImageElement).alt),
    );
    const dialog = page.locator('dialog.lightbox');
    const image = dialog.locator('img');

    await links.nth(1).click();
    await expect(dialog).toBeVisible();
    await expect(image).toHaveAttribute('alt', alts[1]!);
    await expect
      .poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth))
      .toBeGreaterThan(960);

    await dialog.getByRole('button', { name: 'Image suivante' }).click();
    await expect(image).toHaveAttribute('alt', alts[2]!);
    await page.keyboard.press('ArrowRight');
    await expect(image).toHaveAttribute('alt', alts[0]!);
    await page.keyboard.press('ArrowLeft');
    await expect(image).toHaveAttribute('alt', alts[2]!);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('the close button and a click on the image close the view', async ({
    page,
    javaScriptEnabled,
  }) => {
    test.skip(!javaScriptEnabled, 'without JavaScript the image is a plain link');
    await page.goto(PAGE);
    const dialog = page.locator('dialog.lightbox');
    const first = page.locator('a[data-zoom]').first();

    await first.click();
    await dialog.getByRole('button', { name: 'Fermer l’image' }).click();
    await expect(dialog).toBeHidden();

    await first.click();
    await dialog.locator('img').click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
  });

  test('every image links to its large file', async ({ page, request }) => {
    await page.goto(PAGE);
    for (const link of await page.locator('a[data-zoom]').all()) {
      const response = await request.get((await link.getAttribute('href'))!);
      expect(response.headers()['content-type']).toBe('image/webp');
    }
  });

  test('no horizontal scroll with the view open', { tag: '@narrow' }, async ({
    page,
    javaScriptEnabled,
  }) => {
    test.skip(!javaScriptEnabled, 'without JavaScript the image is a plain link');
    await page.goto(PAGE);
    await page.locator('a[data-zoom]').first().click();
    const dialog = page.locator('dialog.lightbox');
    await expect(dialog.getByRole('button', { name: 'Fermer l’image' })).toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Image suivante' })).toBeInViewport();
    const overflow = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    expect(overflow).toBe(0);
  });
});
