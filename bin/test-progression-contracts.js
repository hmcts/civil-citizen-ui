// Runs against the disposable instance containing the entire chart.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2];
const auth = {Authorization: 'Bearer synthetic', ServiceAuthorization: 'synthetic-service'};
const json = {'Content-Type': 'application/json'};
const caseId = '1111222233334444';

async function request(method, path, expected, body, headers = json) {
  const probe = require('node:crypto').randomUUID();
  headers = {...headers, 'X-CUI-Probe': probe};
  const response = await fetch(base + path, {
    method, headers, body: body instanceof FormData || Buffer.isBuffer(body) ? body : JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const success = expected === 'case-document-delete' ? 204 : 200;
  assert.equal(response.status, typeof expected === 'string' ? success : expected, method + ' ' + path);
  if (expected === 409) expected = 'attach-documents-to-case';
  if (expected === 404) {
    // Negative probes are serial. Concurrent successes use the response header.
    const latest = await fetch(base + '/__admin/requests?limit=1', {signal: AbortSignal.timeout(15000)});
    const [event] = (await latest.json()).requests;
    assert.equal(Object.entries(event.request.headers).find(([name]) => name.toLowerCase() === 'x-cui-probe')?.[1], probe);
    assert.equal(event.request.method, method);
    assert.equal(event.request.url, path);
    assert.equal(event.wasMatched, false);
  } else {
    assert.equal(response.headers.get('Matched-Stub-Name'), ['response-claim-address-validation', 'create-claim-address-search'].includes(expected) ? expected : 'thin-client-' + expected, 'Wrong mapping for ' + path);
  }
  return response;
}

async function fees() {
  const lookup = '/fees-register/fees/lookup?';
  const standard = {service: 'civil money claims', jurisdiction1: 'civil', jurisdiction2: 'county court', channel: 'default'};
  const issue = {...standard, event: 'issue', amount_or_volume: '15000.00'};
  const fast = {...issue, jurisdiction2: 'civil', event: 'hearing', keyword: 'FastTrackHrg'};
  const small = {...issue, event: 'hearing', keyword: 'HearingSmallClaims', amount_or_volume: '1500.00'};
  const ga = {...standard, service: 'general', jurisdiction2: 'civil', event: 'general application'};
  for (const [params, mapping, code, amount, version] of [
    [{...ga, keyword: 'GAOnNotice'}, 'general-application-with-notice-fee', 'FEE0445', 321, 1],
    [{...ga, keyword: 'HACFOOnNotice'}, 'general-application-uncloak-fee', 'FEE0448', 184, 1],
    [issue, 'claim-issue-fee', 'FEE0209', 455, 1],
    [{...issue, keyword: 'MoneyClaim'}, 'claim-issue-fee', 'FEE0209', 455, 1],
    [fast, 'fast-track-hearing-fee', 'FEE0444', 619, 1],
    [{...fast, amount_or_volume: '10000.01'}, 'fast-track-hearing-fee', 'FEE0444', 619, 1],
    [{...fast, amount_or_volume: '25000.00'}, 'fast-track-hearing-fee', 'FEE0444', 619, 1],
    [small, 'small-claims-hearing-fee', 'FEE0223', 123, 8],
    [{...ga, keyword: 'GeneralAppWithoutNotice'}, 'general-application-fee', 'FEE0442', 126, 1],
  ]) {
    const data = await (await request('GET', lookup + new URLSearchParams(params), mapping)).json();
    assert.deepEqual([data.code, data.fee_amount, data.version], [code, amount, version]);
    for (const field of Object.keys(params)) {
      if (params.event === 'issue' && field === 'keyword') continue;
      const missing = new URLSearchParams(params);
      missing.delete(field);
      await request('GET', lookup + missing, 404);
    }
  }
  const address = '/search/places/v1/postcode?postcode=IG6%201JD&dataset=DPA%2CLPI';
  const key = {key: 'synthetic'};
  const search = address.replace('IG6%201JD', 'MK5%207HH');
  await request('GET', search, 'create-claim-address-search', undefined, key);
  await request('GET', search, 404);
  await request('GET', search.replace('MK5', 'MK6'), 404, undefined, key);
  await request('GET', search.split('&')[0], 404, undefined, key);
  await request('GET', search.replace('DPA%2CLPI', 'LPI'), 404, undefined, key);
  const response = await request('GET', address, 'response-claim-address-validation', undefined, key);
  assert.equal((await response.json()).results[0].DPA.POSTCODE, 'IG6 1JD');
  await request('GET', address, 404);
  await request('GET', address.replace('DPA%2CLPI', 'DPA'), 404, undefined, key);
  await request('GET', address.replace('IG6', 'IG7'), 404, undefined, key);
  for (const invalid of [
    {...issue, amount_or_volume: '0'}, {...fast, amount_or_volume: '0'}, {...fast, amount_or_volume: '1500'},
    {...fast, amount_or_volume: '10000.00'}, {...fast, amount_or_volume: '25000.01'},
    {...ga, keyword: 'GAOnNotice', event: 'miscellaneous'}, {...ga, keyword: 'HACFOOnNotice', service: 'other'},
    {...issue, keyword: 'GAOnNotice'}, {...issue, keyword: 'unknown'}, {...issue, jurisdiction2: 'civil'},
    {...issue, amount_or_volume: 'invalid'}, {...fast, amount_or_volume: 'invalid'}, {...fast, event: 'issue'},
    {...fast, event: 'miscellaneous'}, {...small, amount_or_volume: '3000.00'}, {...small, event: 'miscellaneous'},
  ]) await request('GET', lookup + new URLSearchParams(invalid), 404);
}

async function documents() {
  const render = {accessKey: 'synthetic', outputName: 'order.pdf', templateName: 'order.docx', outputFormat: 'pdf', data: {caseId}};
  const pdf = await request('POST', '/rs/render', 'docmosis-render', render);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  for (const change of [{templateName: undefined}, {outputFormat: 'html'}, {data: 'invalid'}, {outputName: ' '},
    {accessKey: ''}, {outputName: undefined}, {accessKey: undefined}]) {
    await request('POST', '/rs/render', 404, {...render, ...change});
  }
  await request('POST', '/rs/render', 404, render, {'Content-Type': 'text/plain'});
  await request('PUT', '/rs/render', 404, render);

  const endpoint = '/cases/documents';
  const metadata = {classification: 'RESTRICTED', caseTypeId: 'CIVIL', jurisdictionId: 'CIVIL'};
  const form = (fields = metadata, file = new Blob([bytes], {type: 'application/pdf'}), name = 'order.pdf') => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) if (value) data.set(key, value);
    if (file instanceof Blob) data.set('files', file, name);
    else if (file) data.set('files', file);
    return data;
  };
  const pairs = [];
  await request('POST', endpoint, 404, form(), {...auth, 'Content-Type': 'application/json'});
  for (const [name, type] of [['order.pdf', 'application/pdf'], ['TestCSV.csv', 'text/csv'],
    ['TestDOCX.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['TestJPEG.jpeg', 'image/jpeg']]) {
    const data = name === 'order.pdf' ? bytes : fs.readFileSync('src/test/functionalTests/citizenFeatures/caseProgression/data/' + name);
    const result = await request('POST', endpoint, 'case-document-upload', form(metadata, new Blob([data], {type}), name), auth);
    const [doc] = (await result.json()).documents;
    assert.ok(Math.abs(Date.now() - Date.parse(doc.createdOn)) < 60000, 'CDAM must supply the current upload date');
    // CDAM serves opaque synthetic metadata for all supported MIME types.
    // Civil keeps the original filename outside these transport fields.
    assert.equal(doc.originalDocumentName, 'thin-client-document.pdf');
    assert.equal(doc.size, 321);
    assert.equal(doc.mimeType, type);
    assert.equal(doc.classification, 'RESTRICTED');
    assert.match(doc._links.self.href, /^http:\/\/dm-store-aat\.service\.core-compute-aat\.internal\/documents\/[\da-f-]{36}$/i);
    assert.equal(doc._links.binary.href, doc._links.self.href + '/binary');
    const id = doc._links.self.href.split('/').pop();
    assert.equal(doc.hashToken, 'token-' + id);
    pairs.push({id, hashToken: doc.hashToken});
    const meta = await (await request('GET', endpoint + '/' + id, 'case-document-metadata', undefined, auth)).json();
    assert.equal(meta.mimeType, type);
    assert.equal(meta.hashToken, doc.hashToken);
    assert.equal(meta._links.self.href, doc._links.self.href);
  }
  assert.equal(new Set(pairs.map(pair => pair.id)).size, pairs.length);
  for (const key of Object.keys(metadata)) {
    for (const value of [undefined, key === 'classification' ? 'PUBLIC' : 'UNKNOWN']) {
      await request('POST', endpoint, 404, form({...metadata, [key]: value}), auth);
    }
  }
  for (const file of [null, 'text', new Blob([], {type: 'application/pdf'})]) {
    await request('POST', endpoint, 404, form(metadata, file), auth);
  }
  for (const [key, value] of Object.entries(metadata)) {
    for (const second of [value, 'OTHER']) {
      const duplicate = form();
      duplicate.append(key, second);
      await request('POST', endpoint, 404, duplicate, auth);
    }
  }
  const duplicateFile = form();
  duplicateFile.append('files', new Blob([bytes], {type: 'application/pdf'}), 'order.pdf');
  await request('POST', endpoint, 404, duplicateFile, auth);
  // Preserve a nonempty PDF part and its MIME type while removing only the filename.
  const multipart = new Request(base + endpoint, {method: 'POST', body: form()});
  const raw = Buffer.from(await multipart.arrayBuffer()).toString('latin1');
  const contentType = multipart.headers.get('content-type');
  await request('POST', endpoint, 'case-document-upload', Buffer.from(raw, 'latin1'), {...auth, 'Content-Type': contentType});
  for (const mutation of [raw.replace('; filename="order.pdf"', ''), raw.replace('application/pdf', 'invalid')]) {
    assert.notEqual(raw, mutation);
    await request('POST', endpoint, 404, Buffer.from(mutation, 'latin1'), {...auth, 'Content-Type': contentType});
  }
  const path = endpoint + '/attachToCase';
  const authenticated = {...auth, ...json};
  async function additionalDocument() {
    const result = await request('POST', endpoint, 'case-document-upload', form(), auth);
    const [doc] = (await result.json()).documents;
    return {id: doc._links.self.href.split('/').pop(), hashToken: doc.hashToken};
  }
  while (pairs.length < 10) pairs.push(await additionalDocument());
  const valid = {...metadata, caseId, documentHashTokens: pairs};
  delete valid.classification;
  for (const caseTypeId of ['CIVIL', 'GENERALAPPLICATION']) {
    const target = caseTypeId === 'CIVIL' ? valid : {...valid, caseTypeId, caseId: '2222333344445555',
      documentHashTokens: [await additionalDocument()]};
    const response = await request('PATCH', path, 'attach-documents-to-case', target, authenticated);
    await request('PATCH', path, 'attach-documents-to-case', target, authenticated);
    const otherType = caseTypeId === 'CIVIL' ? 'GENERALAPPLICATION' : 'CIVIL';
    await request('PATCH', path, 409, {...target, caseTypeId: otherType}, authenticated);
    for (const pair of target.documentHashTokens) {
      await request('PATCH', path, 409, {...target, caseId: '3333444455556666', documentHashTokens: [pair]}, authenticated);
    }
    assert.deepEqual(await response.json(), {Result: 'SUCCESS'});
  }
  const parallel = await Promise.all(['4444555566667777', '5555666677778888'].map(async id => {
    const target = {...valid, caseId: id, documentHashTokens: [await additionalDocument()]};
    await request('PATCH', path, 'attach-documents-to-case', target, authenticated);
    return target;
  }));
  assert.notEqual(parallel[0].documentHashTokens[0].id, parallel[1].documentHashTokens[0].id);
  await request('PATCH', path, 409, {...parallel[0], caseId: parallel[1].caseId}, authenticated);
  const disputed = await additionalDocument();
  const compete = async target => {
    const response = await fetch(base + path, {method: 'PATCH', headers: authenticated, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({...target, documentHashTokens: [disputed]})});
    assert.equal(response.headers.get('Matched-Stub-Name'), 'thin-client-attach-documents-to-case');
    return response.status;
  };
  const outcomes = await Promise.all(parallel.map(compete));
  assert.deepEqual([...outcomes].sort(), [200, 409]);
  assert.deepEqual(await Promise.all(parallel.map(compete)), outcomes);
  const fresh = await additionalDocument();
  await request('PATCH', path, 409, {...parallel[0], documentHashTokens: [fresh, pairs.at(-1)]}, authenticated);
  await request('PATCH', path, 'attach-documents-to-case', {...parallel[1], documentHashTokens: [fresh]}, authenticated);
  const unissued = '11111111-1111-4111-8111-111111111111';
  for (const change of [
    {documentHashTokens: [{id: unissued, hashToken: 'token-' + unissued}]},
    {documentHashTokens: [pairs[0], {id: unissued, hashToken: 'token-' + unissued}]},
    {documentHashTokens: [{...pairs[0], hashToken: pairs[0].id}]},
    {documentHashTokens: [{...pairs[0], hashToken: 'bad-token'}]},
    {documentHashTokens: [pairs[0], pairs[0]]},
    {documentHashTokens: [{hashToken: pairs[0].hashToken}]},
    {documentHashTokens: [{...pairs[0], id: unissued}]},
    {caseId: '123'}, {caseTypeId: 'UNKNOWN'}, {jurisdictionId: 'UNKNOWN'},
    {documentHashTokens: []}, {documentHashTokens: [{id: pairs[0].id}]},
    {documentHashTokens: [pairs[0], {...pairs[1], id: 'bad-id'}]},
    {documentHashTokens: [pairs[0], {...pairs[1], hashToken: pairs[0].hashToken}]}]) {
    await request('PATCH', path, 404, {...valid, ...change}, authenticated);
  }
  await request('PATCH', path, 404, valid, {...auth, 'Content-Type': 'text/plain'});
  await request('PATCH', endpoint + '/attach-to-case', 404, valid, authenticated);
  const resource = endpoint + '/' + pairs[0].id;
  for (const suffix of ['', '/binary']) {
    await request('GET', endpoint + '/' + unissued + suffix, 404, undefined, auth);
    await request('GET', endpoint + '/not-a-uuid' + suffix, 404, undefined, auth);
  }
  await request('DELETE', endpoint + '/' + unissued + '?permanent=true', 404, undefined, auth);
  await request('DELETE', endpoint + '/not-a-uuid?permanent=true', 404, undefined, auth);
  const binary = await request('GET', resource + '/binary', 'case-document-binary', undefined, auth);
  assert.equal(binary.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await binary.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  for (const header of Object.keys(auth)) {
    const missing = {...auth};
    delete missing[header];
    await request('POST', endpoint, 404, form(), missing);
    await request('PATCH', path, 404, valid, {...json, ...missing});
    await request('GET', resource, 404, undefined, missing);
    await request('GET', resource + '/binary', 404, undefined, missing);
    await request('DELETE', resource + '?permanent=true', 404, undefined, missing);
  }
  await request('DELETE', resource + '?permanent=unknown', 404, undefined, auth);
  await request('DELETE', resource, 404, undefined, auth);
  await request('DELETE', resource + '?permanent=false', 'case-document-delete', undefined, auth);
  await request('DELETE', resource + '?permanent=true', 'case-document-delete', undefined, auth);
}

async function main() {
  await fees();
  await documents();
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
