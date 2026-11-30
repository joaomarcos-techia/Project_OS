import { expect, test } from '@playwright/test';

const enabled = process.env.E2E_ABACATEPAY_PLAN_UI === '1';
const origin = process.env.E2E_BASE_URL;
const catalog = [1, 2, 3, 4, 5].map((doctors) => ({
  id: `00000000-0000-4000-8000-00000000000${doctors}`,
  code: doctors === 1 ? 'consultorio_2026' : `clinica_2026_${doctors}`,
  name: doctors === 1 ? 'Consultório' : `Clínica ${doctors}`,
  priceCents: doctors === 1 ? 19700 : 39700 + (doctors - 2) * 14700,
  cycle: 'monthly',
}));

/** Actual TSX/CSS in an isolated local Next harness; HTTP doubles, no Auth/DB/payment proof. */
for (const width of [375, 430, 768, 1440]) {
  test(`expired trial at ${width}px shows payment requirement without offering a new trial`, async ({
    page,
  }) => {
    test.skip(!enabled, 'Explicit isolated local harness required');
    expect(origin && new URL(origin).hostname).toBe('127.0.0.1');
    await page.setViewportSize({ width, height: 1000 });
    await page.route('**/api/signup/plan', (route) =>
      route.fulfill({
        json: {
          status: 'email_verified',
          rowVersion: 7,
          clinicName: 'Clínica sintética UI',
          selectedPlanId: catalog[0]?.id,
          selectedBillingCycle: 'monthly',
          plans: catalog,
          trialDays: 14,
          offerTrialEndsAt: '2026-11-01T12:00:00.000Z',
          signupFlow: 'trial_first',
        },
      }),
    );
    await page.goto('/cadastro/qoro-billing-harness');
    await expect(page.getByRole('heading', { name: 'Avaliação encerrada' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Concluir cadastro para contratar' }),
    ).toBeVisible();
    await expect(page.getByText('R$ 0,00 · sem cartão')).toHaveCount(0);
    await expect(page.getByText('O que você pode testar')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
  for (const state of ['processing', 'paused']) {
    test(`billing ${state} at ${width}px preserves progress without another financial POST`, async ({
      page,
    }) => {
      test.skip(!enabled, 'Explicit isolated local harness required');
      expect(origin && new URL(origin).hostname).toBe('127.0.0.1');
      await page.setViewportSize({ width, height: 1000 });
      let writes = 0;
      await page.route('**/api/billing/**', (route) => {
        if (route.request().method() === 'POST') writes++;
        return route.abort();
      });
      await page.goto('/cadastro/qoro-billing-harness?billingState=' + state);
      await expect(
        page.getByText(
          state === 'processing'
            ? 'Pagamento em verificação'
            : 'Contratação temporariamente indisponível',
          { exact: true },
        ),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Contratar assinatura' })).toHaveCount(0);
      await expect(page.getByText('Pagamento confirmado', { exact: true })).toHaveCount(0);
      if (state === 'processing') {
        await page.getByRole('button', { name: 'Atualizar confirmação' }).click();
        await expect(page.getByText('Pagamento em verificação', { exact: true })).toBeVisible();
      }
      expect(writes).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    });
  }
  for (const doctors of [2, 3, 4, 5]) {
    test(`${doctors} doctors: redesigned summary, one click and preserved price at ${width}px`, async ({
      page,
    }) => {
      test.skip(!enabled, 'Explicit isolated local harness required');
      expect(origin && new URL(origin).hostname).toBe('127.0.0.1');
      await page.setViewportSize({ width, height: 1000 });
      const chosen = catalog[doctors - 1];
      if (!chosen) throw new Error('Missing synthetic plan');
      let selectedPlanId: string | null = null;
      let rowVersion = 7;
      const writes: string[] = [];
      await page.route('**/api/signup/plan', async (route) => {
        if (route.request().method() === 'PUT') {
          expect(route.request().postDataJSON()).toEqual({
            planId: chosen.id,
            cycle: 'monthly',
            rowVersion: 7,
          });
          writes.push('plan');
          selectedPlanId = chosen.id;
          rowVersion++;
          await route.fulfill({
            json: { rowVersion, selectedPlanId, selectedBillingCycle: 'monthly' },
          });
          return;
        }
        expect(route.request().method()).toBe('GET');
        await route.fulfill({
          json: {
            status: 'email_verified',
            rowVersion,
            clinicName: 'Clínica sintética UI',
            selectedPlanId,
            selectedBillingCycle: 'monthly',
            plans: catalog,
            trialDays: 14,
            offerTrialEndsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
            signupFlow: 'trial_first',
          },
        });
      });
      await page.route('**/api/signup/checkout', async (route) => {
        expect(route.request().method()).toBe('POST');
        expect(route.request().postDataJSON()).toEqual({});
        expect(selectedPlanId).toBe(chosen.id);
        writes.push('trial');
        await route.fulfill({ json: { state: 'provisioned' } });
      });
      await page.route('**/auth/session-refresh?next=/dashboard', (route) =>
        route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<h1>Destino sintético da avaliação</h1>',
        }),
      );
      await page.goto('/cadastro/qoro-billing-harness');
      const selectDoctors = async () => {
        await page.getByRole('button', { name: /^Clínica/u }).click();
        const moreDoctors = page.getByRole('button', { name: 'Mais um médico' });
        for (let count = 2; count < doctors; count++) await moreDoctors.click();
      };
      await selectDoctors();
      const summary = page.getByRole('complementary');
      await expect(summary.getByRole('heading', { name: 'Clínica' })).toBeVisible();
      await expect(summary.getByText('Total mensal', { exact: true })).toBeVisible();
      await expect(summary).toContainText(
        new RegExp(`R\\$\\s*${(chosen.priceCents / 100).toFixed(2).replace('.', ',')}`),
      );
      await expect(
        page.getByRole('group', { name: 'Médicos na clínica' }).locator('output'),
      ).toHaveText(String(doctors));
      await expect(summary.getByText('Até 3 acessos administrativos')).toBeVisible();
      await expect(summary.getByText('Pessoas no total').locator('..')).toContainText(
        `Até ${doctors + 3}`,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.reload();
      expect(writes).toEqual([]);
      await selectDoctors();
      await page.getByRole('button', { name: 'Começar avaliação gratuita' }).evaluate((element) => {
        if (!(element instanceof HTMLButtonElement)) throw new Error('Expected native button');
        element.click();
        element.click();
      });
      await expect(
        page.getByRole('heading', { name: 'Destino sintético da avaliação' }),
      ).toBeVisible();
      expect(writes).toEqual(['plan', 'trial']);
    });
  }
}

test('paid subscription hydrates after repeated reloads on desktop and mobile', async ({
  page,
}) => {
  test.skip(!enabled, 'Explicit isolated local harness required');
  expect(origin && new URL(origin).hostname).toBe('127.0.0.1');
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydration|React error #418/u.test(message.text())) {
      browserErrors.push(message.text());
    }
  });

  for (const width of [375, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/cadastro/qoro-billing-harness?billingState=abacate-paid');
    for (let attempt = 0; attempt < 12; attempt++) {
      await expect(page.getByText('Pagamento confirmado', { exact: true })).toBeVisible();
      await page.reload();
    }
  }
  expect(browserErrors).toEqual([]);
});
