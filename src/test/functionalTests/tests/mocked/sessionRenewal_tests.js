const assert = require('node:assert/strict');

Feature('Reduced-stack | Session renewal').tag('@reduced-stack');

Scenario('The signed-in dashboard renders a working renewal token', async ({I}) => {
  // The reduced-stack app creates its fixture user on the first request.
  await I.amOnPage('/eligibility/over-18');
  await I.usePlaywrightTo('verify the initial renewal on dashboard load', async ({page}) => {
    const [renewal, dashboard] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/session/extend'),
      page.goto(new URL('/dashboard', page.url()).href),
    ]);
    assert.equal(dashboard.status(), 200);
    await page.getByRole('heading', {name: 'Your money claims account', exact: true}).waitFor();
    assert.equal(renewal.status(), 200);
    assert.equal((await renewal.json()).extended, true);
  });
}).tag('@reduced-stack @mocked-functional');
