// Resource page of the YouTube channel: what the form sends, its two answers, and narrow screens.
// The service behind the form is covered by tests/unit/inscription.test.ts.
import { expect, test } from '@playwright/test';

const PAGE = '/fr/fiches/agent-ia/';

test('the form sends the address and the resource', async ({ page }) => {
  let sent = '';
  await page.route('**/api/inscription', (route) => {
    sent = route.request().postData() ?? '';
    return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' });
  });
  await page.goto(PAGE);
  await expect(page.locator('#merci')).toBeHidden();
  await expect(page.locator('#erreur')).toBeHidden();
  await page.getByLabel('Ton adresse e-mail').fill('camille@example.com');
  await page.getByRole('button', { name: 'Recevoir la fiche' }).click();
  await expect.poll(() => sent).not.toBe('');
  expect(Object.fromEntries(new URLSearchParams(sent))).toEqual({
    fiche: 'agent-ia',
    site: '',
    email: 'camille@example.com',
  });
});

test('the page shows the answer of the service', async ({ page }) => {
  await page.goto(`${PAGE}#merci`);
  await expect(page.getByRole('heading', { name: 'Regarde ta boîte mail' })).toBeVisible();
  await expect(page.locator('form')).toBeHidden();

  await page.goto('about:blank');
  await page.goto(`${PAGE}#erreur`);
  await expect(page.getByText("Ça n'a pas marché")).toBeVisible();
  await expect(page.locator('form')).toBeVisible();
});

test('the sheet and the privacy page are served', async ({ page, request }) => {
  const pdf = await request.get('/fiches/fiche-agent-ia.pdf');
  expect(pdf.ok()).toBe(true);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await page.goto(PAGE);
  await page.getByRole('link', { name: 'Ce que je fais de ton adresse' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/adresse e-mail/);
});

test('the legal notice is linked from the whole site', async ({ page }) => {
  for (const [path, name] of [
    ['/fr/', 'Mentions légales'],
    ['/en/', 'Legal notice (in French)'],
    [PAGE, 'Mentions légales'],
  ] as const) {
    await page.goto(path);
    await page.locator('footer').getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mentions légales');
    await expect(page.locator('main')).toContainText('OVH SAS');
  }
});

test('nothing overflows @narrow', async ({ page }) => {
  for (const path of [
    PAGE,
    `${PAGE}#merci`,
    '/fr/confidentialite/',
    '/fr/mentions-legales/',
    '/en/',
  ]) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBe(0);
  }
});
