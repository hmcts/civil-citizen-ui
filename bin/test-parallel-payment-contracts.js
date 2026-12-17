#!/usr/bin/env node
const assert = require('node:assert/strict');
const {workerPlan} = require('./functional-baseline');
const baseUrl = process.argv[2];

const auth = {Authorization: 'Bearer synthetic', ServiceAuthorization: 'synthetic'};
const family = amount => ({455: 'claim', 619: 'hearing', 126: 'general-application', 123: 'small-claims-hearing',
  321: 'general-application-notice', 184: 'general-application-uncloak'})[amount];
async function request(path, expected = 200, body, contentType = 'application/json', headers = auth, statusMapping) {
  const probe = require('node:crypto').randomUUID();
  const response = await fetch(`${baseUrl}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {...headers, 'X-CUI-Probe': probe, 'Content-Type': contentType},
    body: body && JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expected, path);
  if (expected === 404) {
    const latest = await fetch(baseUrl + '/__admin/requests?limit=1', {signal: AbortSignal.timeout(15000)});
    const [event] = (await latest.json()).requests;
    assert.equal(Object.entries(event.request.headers).find(([name]) => name.toLowerCase() === 'x-cui-probe')?.[1], probe);
    assert.equal(event.request.url, path);
    assert.equal(event.wasMatched, false, 'Expected a genuinely unmatched request');
  } else {
    const page = {'/thin-pay/card': 'card-entry-page', '/thin-pay/confirm': 'confirm-card-payment-page',
      '/thin-pay/complete': 'complete-card-payment'};
    const mapping = statusMapping || page[path.split('?')[0]] ||
      (path === '/service-request' ? 'create-service-request' : 'create-' + family(body.amount) + '-card-payment');
    assert.equal(response.headers.get('Matched-Stub-Name'), 'thin-client-' + mapping, 'Unexpected payment mapping');
  }
  return response;
}

async function main() {
  const scripts = require('../package.json').scripts;
  const standardWorkers = Number(scripts['test:civil-citizen-pr'].match(/--suites (\d+)/)[1]);
  const optimisedWorkers = workerPlan(require('../docs/functional-baseline.json'), 'pr').workers;
  assert.ok(optimisedWorkers >= standardWorkers, 'Optimised concurrency must match or exceed standard');
  // More simultaneous payments than workers, including repeated amounts and
  // unfinished replacements for the same service request/case.
  const fee = {code: 'FEE0209', calculated_amount: 455, version: '1', volume: 1};
  const service = {
    case_reference: '000MC001', ccd_case_number: '1111222233334444', fees: [fee],
    hmcts_org_id: 'AAA6', call_back_url: 'https://example.test/service-request-update-claim-issued',
    case_payment_request: {action: 'Case Submit', responsible_party: 'Synthetic party'},
  };
  await request('/service-request', 404, service, 'text/plain');
  for (const missing of ['case_reference', 'ccd_case_number', 'fees', 'hmcts_org_id', 'call_back_url', 'case_payment_request']) {
    await request('/service-request', 404, {...service, [missing]: undefined});
  }
  await request('/service-request', 404, {...service, case_payment_request: {...service.case_payment_request, action: 'payment'}});
  await request('/service-request', 404, {...service, call_back_url: 'https://example.test/wrong'});
  await request('/service-request', 404, {...service, case_reference: ' '});
  const ordinary = 'https://example.test/service-request-update';
  const hearing = {...fee, code: 'FEE0444', calculated_amount: 619};
  // Civil FeesServiceTest supplies this synthetic other-remedy response.
  const remedy = {...fee, code: 'test_fee_code', calculated_amount: 1};
  const multi = await (await request('/service-request', 201, {...service, fees: [fee, remedy]})).json();
  for (const items of [[fee, fee], [fee, hearing], [fee, {...remedy, code: 'FEE9999'}], [remedy, fee], [fee, remedy, remedy]]) {
    await request('/service-request', 404, {...service, fees: items});
  }
  for (const control of [service, {...service, call_back_url: ordinary, fees: [hearing]}]) {
    for (const authority of ['example.test', 'example.test:1', 'example.test:65535']) {
      await request('/service-request', 201, {...control, call_back_url: control.call_back_url.replace('example.test', authority)});
    }
    for (const authority of ['example.test?next=', 'example.test#', 'user@example.test', 'host:invalid', 'host:99999',
      'example.test:0', 'example.test:', 'example.test:01', 'example.test:65536']) {
      await request('/service-request', 404, {...control, call_back_url: control.call_back_url.replace('example.test', authority)});
    }
    for (const suffix of ['?extra=1', '#extra']) {
      await request('/service-request', 404, {...control, call_back_url: control.call_back_url + suffix});
    }
    for (const change of [{calculated_amount: control.fees[0].calculated_amount + 1}, {version: '2'}, {volume: 2}]) {
      await request('/service-request', 404, {...control, fees: [{...control.fees[0], ...change}]});
    }
  }
  await request('/service-request', 404, {...service, call_back_url: ordinary});
  await request('/service-request', 404, {...service, fees: [hearing]});
  await request('/service-request', 404, {...service, call_back_url: ordinary, fees: [hearing, remedy]});
  for (const change of [{code: 'FEE9999'}, {calculated_amount: 123}, {version: 'v1'}, {code: 'FEE0444'}, {code: ''}, {version: ''}, {volume: 0}, {calculated_amount: -1}]) {
    await request('/service-request', 404, {...service, fees: [{...fee, ...change}]});
  }

  const fees = [fee, {code: 'FEE0444', calculated_amount: 619}, {code: 'FEE0442', calculated_amount: 126},
    {code: 'FEE0223', calculated_amount: 123, version: '8'}, {code: 'FEE0445', calculated_amount: 321},
    {code: 'FEE0448', calculated_amount: 184}].map(item => ({...fee, ...item}));
  for (const change of [{case_reference: 'bad-ref'}, {hmcts_org_id: 'AAA8'}]) {
    await request('/service-request', 404, {...service, ...change});
  }
  // Certificate and variation applications share GA service creation but have no synthetic card path.
  const serviceOnly = [{...fee, code: 'FEE0459', calculated_amount: 19, version: '4'}, {...fee, code: 'FEE0447', calculated_amount: 120}];
  for (const ga of [fees[2], fees[4], fees[5], ...serviceOnly]) {
    const application = {...service, call_back_url: ordinary, fees: [ga], case_reference: service.ccd_case_number};
    const created = await (await request('/service-request', 201, application)).json();
    for (const change of [{case_reference: '1111222233334445'}, {case_reference: service.case_reference}, {call_back_url: service.call_back_url},
      {fees: [{...ga, calculated_amount: ga.calculated_amount + 1}]}, {fees: [{...ga, version: '2'}]}]) {
      await request('/service-request', 404, {...application, ...change});
    }
    if (serviceOnly.includes(ga)) continue;
    const url = 'https://example.test/general-application/payment-confirmation/2222333344445555/gaid/';
    const payload = {amount: ga.calculated_amount, currency: 'GBP', language: 'en', 'return-url': url + service.ccd_case_number};
    const route = '/service-request/' + created.service_request_reference + '/card-payments';
    await request(route, 201, payload);
    await request(route, 404, {...payload, 'return-url': url + '1111222233334445'});
    await request(route, 404, {...payload, amount: ga.calculated_amount === 126 ? 321 : 126});
  }
  for (const change of [{version: '99'}, {calculated_amount: 2}, {volume: 2}]) {
    await request('/service-request', 404, {...service, fees: [fee, {...remedy, ...change}]});
  }
  const references = await Promise.all(Array.from({length: optimisedWorkers}, async (_, index) => {
    const payload = {...service, ccd_case_number: String(1111222233334444 + index), fees: [fees[index % fees.length]]};
    if (index % fees.length !== 0) payload.call_back_url = 'https://example.test/service-request-update';
    if (family(payload.fees[0].calculated_amount).startsWith('general-application')) payload.case_reference = payload.ccd_case_number;
    const created = await (await request('/service-request', 201, payload)).json();
    return created.service_request_reference;
  }));
  assert.equal(new Set(references).size, references.length);
  const valid = {amount: 455, currency: 'GBP', language: 'en', 'return-url': 'https://example.test/claim-issued-payment-confirmation/1111222233334444'};
  const {getClaimFee} = require('../src/test/functionalTests/specClaimHelpers/fixtures/events/claimAmountAndFee');
  await request('/service-request/' + multi.service_request_reference + '/card-payments', 404, valid);
  for (const amount of ['100', '1500', '3000', '11000', '15000', '26000', '30000', '150000']) {
    const {code, version, calculatedAmountInPence} = getClaimFee(amount);
    const issue = {code, version, volume: 1, calculated_amount: Number(calculatedAmountInPence) / 100};
    const created = await (await request('/service-request', 201, {...service, fees: [issue]})).json();
    await request('/service-request/' + created.service_request_reference + '/card-payments', 404, valid);
    for (const change of [{version: '99'}, {calculated_amount: issue.calculated_amount + 1}, {code: 'FEE0444'}]) {
      await request('/service-request', 404, {...service, fees: [{...issue, ...change}]});
    }
  }
  await request('/service-request/' + references[0] + '/card-payments', 404, valid, 'text/plain');
  for (const change of [{currency: 'USD'}, {amount: 115}, {language: 'invalid'}, {'return-url': 'https://example.test/unrelated'}]) {
    await request('/service-request/' + references[0] + '/card-payments', 404, {...valid, ...change});
  }
  await request('/service-request/2026-THIN-CLIENT-00000000-0000-4000-8000-000000000000/card-payments', 404, valid);

  await request('/service-request/' + references[3] + '/card-payments', 404,
    {...valid, currency: 'USD', amount: 123, 'return-url': 'https://example.test/hearing-payment-confirmation/1111222233334447'});

  const create = index => '/service-request/' + references[index] + '/card-payments';
  // Swap two live claim references, then try a hearing on the original case.
  await request(create(6), 404, valid);
  await request(create(0), 404, {...valid, 'return-url': valid['return-url'].replace('4444', '4448')});
  await request(create(0), 404, {...valid, amount: 619});
  await request(create(0), 404, {...valid, 'return-url': 'https://example.test/hearing-payment-confirmation/1111222233334444'});
  await request(create(1), 404, {...valid, amount: 123, 'return-url': 'https://example.test/hearing-payment-confirmation/1111222233334445'});
  const cardBody = batch => {
    const amount = fees[batch % fees.length].calculated_amount;
    const path = amount === 455 ? 'claim-issued-payment-confirmation' :
      family(amount).startsWith('general-application') ? 'general-application/payment-confirmation/2222333344445555/gaid' : 'hearing-payment-confirmation';
    const returnUrl = 'https://example.test/' + path + '/' + (1111222233334444 + batch);
    return {amount, currency: 'GBP', language: batch % 2 ? 'cy' : 'en', 'return-url': returnUrl};
  };
  // Mutate one field at a time against every independently declared matcher.
  for (let i = 0; i < fees.length; i++) {
    const body = cardBody(i);
    await request(create(i), 404, body, 'text/plain');
    for (const change of [{language: undefined}, {language: 'de'}, {currency: 'USD'}, {amount: body.amount + 1},
      {'return-url': undefined}]) {
      await request(create(i), 404, {...body, ...change});
    }
    const url = body['return-url'];
    const authorities = ['user@example.test', ':443', 'example.test:bad', 'example.test:', 'example.test:0', 'example.test:65536'];
    for (const invalid of [...authorities.map(host => url.replace('example.test', host)),
      url + '?extra=1', url + '#extra', url.replace('confirmation', 'other'), url.replace(/\d{16}$/, '9999888877776666')]) {
      await request(create(i), 404, {...body, 'return-url': invalid});
    }
    await request(create(i), 201, {...body, 'return-url': url.replace('https://example.test', 'http://localhost:3001')});
  }
  const payments = await Promise.all(Array.from({length: optimisedWorkers * 2}, async (_, index) => {
    const batch = index % optimisedWorkers;
    const body = cardBody(batch);
    const {amount, 'return-url': returnUrl} = body;
    const payment = await (await request(create(batch), 201, body)).json();
    assert.equal(payment.status, 'Initiated');
    const next = new URL(payment.next_url.replace('__WIREMOCK_PUBLIC_URL__', baseUrl));
    assert.equal(next.searchParams.get('payment_ref'), payment.payment_reference);
    assert.equal(next.searchParams.get('return_url'), returnUrl);
    assert.equal(Number(next.searchParams.get('amount')), amount);
    return {...payment, next, returnUrl, amount, serviceRequest: references[batch]};
  }));
  assert.equal(new Set(payments.map(p => p.payment_reference)).size, payments.length);
  async function status(payment, expected) {
    const mapping = (expected === 'Success' ? 'successful-' : 'initiated-') + family(payment.amount) + '-card-payment-status';
    const data = await (await request('/card-payments/' + payment.payment_reference + '/statuses', 200, undefined,
      'application/json', auth, mapping)).json();
    assert.equal(data.status, expected);
    assert.equal(data.reference, payment.payment_reference);
    assert.equal(data.amount, payment.amount);
    assert.equal(data.external_reference, payment.external_reference);
    assert.equal(data.payment_group_reference, payment.serviceRequest);
    assert.deepEqual(data.status_histories.map(h => h.status), expected === 'Success' ? ['Initiated', 'Success'] : ['Initiated']);
  }
  await Promise.all(payments.map(p => status(p, 'Initiated')));
  await request(`/thin-pay/complete${payments[0].next.search}`, 404);
  await request('/thin-pay/confirm' + payments[0].next.search, 404);
  for (const key of Object.keys(auth)) {
    const headers = {...auth};
    delete headers[key];
    await request('/service-request', 404, service, 'application/json', headers);
    await request(create(0), 404, valid, 'application/json', headers);
    await request('/card-payments/' + payments[0].payment_reference + '/statuses', 404, undefined, 'application/json', headers);
  }
  await request('/thin-pay/card' + payments[0].next.search);
  await request('/thin-pay/complete' + payments[0].next.search, 404);
  // Enter/confirm pages retain the reference and do not complete payment yet.
  await Promise.all(payments.map(async payment => {
    const card = await (await request(`${payment.next.pathname}${payment.next.search}`)).text();
    assert.ok(card.includes(`name="payment_ref" value="${payment.payment_reference}"`));
    const confirm = await (await request(`/thin-pay/confirm${payment.next.search}`)).text();
    const total = 'Total amount: &pound;' + (payment.amount === 455 ? '455.00' : payment.amount);
    for (const page of [card, confirm]) assert.ok(page.includes(total + '</p>'), 'Incorrect card payment summary');
    assert.ok(confirm.includes('action="/thin-pay/complete"'));
    assert.ok(confirm.includes(`name="payment_ref" value="${payment.payment_reference}"`));
    await status(payment, 'Initiated');
  }));
  const completed = payments.slice(0, optimisedWorkers);
  const unfinished = payments.slice(optimisedWorkers);
  await Promise.all(completed.reverse().map(async payment => {
    const response = await request(`/thin-pay/complete${payment.next.search}`, 303);
    assert.equal(response.headers.get('location'), payment.returnUrl);
  }));
  // A status read must not consume/reset success or affect another payment.
  for (let repeat = 0; repeat < 3; repeat++) {
    await Promise.all([...completed.map(p => status(p, 'Success')), ...unfinished.map(p => status(p, 'Initiated'))]);
  }
  const pending = unfinished[0];
  for (const path of ['/thin-pay/card', '/thin-pay/confirm', '/thin-pay/complete']) {
    const wrong = new URLSearchParams(pending.next.search);
    wrong.delete('payment_ref');
    await request(path + '?' + wrong, 404);
    wrong.set('payment_ref', 'RC-THIN-CLIENT-CLAIM-00000000-0000-4000-8000-000000000000');
    await request(`${path}?${wrong}`, 404);
    wrong.set('payment_ref', pending.payment_reference);
    wrong.set('amount', '999');
    await request(`${path}?${wrong}`, 404);
    wrong.set('amount', pending.next.searchParams.get('amount'));
    wrong.set('return_url', 'https://example.test/another-case');
    await request(`${path}?${wrong}`, 404);
  }
  await request(`/thin-pay/complete${completed[0].next.search}`, 404);
  await request('/card-payments/RC-THIN-CLIENT-CLAIM-00000000-0000-4000-8000-000000000000/statuses', 404);
  await status(pending, 'Initiated');
  console.log(`Payment isolation passed for ${payments.length} interleaved payments (${optimisedWorkers} workers).`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
