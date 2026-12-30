// Resource page of the YouTube channel: what the form sends, its two answers, and narrow screens.
// The service behind the form is covered by tests/unit/inscription.test.ts.
import { expect, test } from '@playwright/test';

const PAGE = '/fr/fiches/agent-ia/';
const SHEETS = [
  { resource: 'agent-ia', path: PAGE, pdf: '/fiches/fiche-agent-ia.pdf' },
  {
    resource: 'regles',
    path: '/fr/fiches/regles/',
    pdf: '/fiches/fiche-trier-regles-agent-ia.pdf',
  },
  {
    resource: 'reapprendre',
    path: '/fr/fiches/reapprendre/',
    pdf: '/fiches/fiche-reapprendre.pdf',
  },
  {
    resource: 'preuves',
    path: '/fr/fiches/preuves/',
    pdf: '/fiches/fiche-preuves-agent-ia.pdf',
  },
];

for (const { resource, path, pdf } of SHEETS) {
  test(`the form sends the address and the resource: ${resource}`, async ({ page }) => {
    let sent = '';
    await page.route('**/api/inscription', (route) => {
      sent = route.request().postData() ?? '';
      return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' });
    });
    await page.goto(path);
    await expect(page.locator('#merci')).toBeHidden();
    await expect(page.locator('#erreur')).toBeHidden();
    await page.getByLabel('Ton adresse e-mail').fill('camille@example.com');
    await page.getByRole('button', { name: 'Recevoir la fiche' }).click();
    await expect.poll(() => sent).not.toBe('');
    expect(Object.fromEntries(new URLSearchParams(sent))).toEqual({
      fiche: resource,
      site: '',
      email: 'camille@example.com',
    });
  });

  test(`the page shows the answer of the service: ${resource}`, async ({ page }) => {
    await page.goto(`${path}#merci`);
    await expect(page.getByRole('heading', { name: 'Regarde ta boîte mail' })).toBeVisible();
    await expect(page.locator('form')).toBeHidden();

    await page.goto('about:blank');
    await page.goto(`${path}#erreur`);
    await expect(page.getByText("Ça n'a pas marché")).toBeVisible();
    await expect(page.locator('form')).toBeVisible();
  });

  test(`the sheet and the privacy page are served: ${resource}`, async ({ page, request }) => {
    const file = await request.get(pdf);
    expect(file.ok()).toBe(true);
    expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');
    await page.goto(path);
    await page.getByRole('link', { name: 'Ce que je fais de ton adresse' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/adresse e-mail/);
  });
}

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
    ...SHEETS.flatMap(({ path }) => [path, `${path}#merci`]),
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
