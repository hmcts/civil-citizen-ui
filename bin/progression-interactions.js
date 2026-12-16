const assert = require('node:assert/strict');
const {interactionKeys, requiredMappings} = require('./progression-inventory');
const {setupProfiles} = require('../docs/functional-progression.json');
const {countDocumentConflicts} = require('../src/test/functionalTests/diagnostics/collectWiremockDiagnostics');

async function journal() {
  const url = new URL('/__admin/requests?limit=10000', process.env.WIREMOCK_URL);
  const response = await fetch(url, {signal: AbortSignal.timeout(30000)});
  assert.equal(response.status, 200, 'WireMock journal unavailable');
  const {requests, meta, requestJournalDisabled} = await response.json();
  assert.ok(!requestJournalDisabled && Array.isArray(requests) && meta?.total === requests.length &&
    requests.every(e => typeof e.id === 'string' && e.id) && new Set(requests.map(e => e.id)).size === requests.length, 'Incomplete WireMock journal');
  return requests;
}

// A fresh preview may have no traffic yet. Give it a real journal entry so
// resets and eviction remain detectable while the baseline workers run.
async function baselineCursor() {
  let requests = await journal();
  if (!requests.length) {
    const probe = await fetch(new URL('/health', process.env.WIREMOCK_URL), {signal: AbortSignal.timeout(15000)});
    assert.equal(probe.status, 200, 'WireMock health probe failed');
    requests = await journal();
  }
  assert.ok(requests.length, 'Missing WireMock baseline cursor');
  return requests[0].id;
}

// The preview is exclusive to this run. WireMock returns newest first.
// Retain only counts and names from the checked-in mappings, never bodies or URLs.
function since(requests, previous) {
  const end = requests.findIndex(e => e.id === previous);
  assert.ok(end >= 0, 'Journal reset or start evicted');
  return requests.slice(0, end).reverse();
}

const probes = new Map([['health', '/health'], ['health-liveness', '/health/liveness'], ['health-readiness', '/health/readiness']]);

// Check the baseline independently of Codecept's best-effort teardown hooks.
// Continue from the same snapshot so late traffic cannot fall between checks.
function comparisonJournal(summary, baselineStart, read = journal) {
  let previous;
  return async result => {
    const baseline = !previous;
    const target = result || summary;
    target.failureStage = baseline ? 'baseline-journal' : 'journal';
    const requests = await read();
    const events = since(requests, previous || baselineStart);
    previous = requests[0].id;
    const unmatched = events.filter(e => e.wasMatched !== true).length;
    if (baseline) {
      const documentOwnershipConflicts = countDocumentConflicts(events);
      summary.baselineWiremock = {unmatched, documentOwnershipConflicts};
      assert.equal(documentOwnershipConflicts, 0, 'Baseline document ownership conflict');
    } else if (result || unmatched) target.unmatched = unmatched;
    assert.equal(unmatched, 0, 'Unmatched WireMock requests');
    const business = events.filter(({stubMapping, request, response}) => {
      const path = probes.get(stubMapping?.name);
      if (!path) return true;
      assert.ok(request.method === 'GET' && request.url === path && response.status === 200, 'Invalid WireMock health probe');
      return false;
    });
    if (baseline) {
      assert.ok(business.length && business.every(e => e.stubMapping?.name && Number.isInteger(e.response?.status)),
        'Missing or incomplete baseline WireMock traffic');
    } else if (!result) assert.equal(business.length, 0, 'Unexpected WireMock traffic between journeys');
    delete target.failureStage;
    return business;
  };
}

function json(message) {
  return JSON.parse(message.bodyAsBase64 ? Buffer.from(message.bodyAsBase64, 'base64').toString() : message.body);
}

function expectedTraffic(row) {
  const keys = interactionKeys(row);
  const families = ['claim'];
  if (row.feeLookup) families.push('hearing');
  if (keys.includes('ga-extension')) families.push('general-application');
  const card = keys.includes('payment') && families.at(-1);
  const required = requiredMappings(row);
  const allowed = new Set([...required, 'thin-client-attach-documents-to-case',
    ...['metadata', 'binary', 'delete'].map(kind => 'thin-client-case-document-' + kind)]);
  if (card) {
    allowed.add('thin-client-initiated-' + card + '-card-payment-status');
    for (const page of ['card-entry-page', 'confirm-card-payment-page', 'complete-card-payment']) allowed.add('thin-client-' + page);
  }
  return {families, card, cardVisits: card === 'hearing' ? 2 : 1, required, allowed};
}

// Archived counts can establish cardinality. Only the live journal can establish order and ownership.
function verifyMappingCounts(row, hits) {
  const {families, card, cardVisits, required, allowed} = expectedTraffic(row);
  for (const name of required) assert.ok(Object.hasOwn(hits, name), 'Missing ' + name);
  for (const [name, count] of Object.entries(hits)) {
    assert.ok(allowed.has(name), 'Unexpected mock operation');
    assert.ok(Number.isSafeInteger(count) && count > 0, 'Invalid mapping count');
  }
  assert.equal(hits['thin-client-create-service-request'], families.length, 'Incorrect service request count');
  if (row.boundary === 'evidence') {
    assert.ok(hits['thin-client-case-document-upload'] >= 2, 'Missing separate PDF and JPEG uploads');
  }
  if (!card) return;
  assert.equal(hits['thin-client-card-entry-page'], cardVisits, 'Incorrect card entry count');
  assert.equal(hits['thin-client-confirm-card-payment-page'], 1, 'Incorrect card confirmation count');
  assert.equal(hits['thin-client-complete-card-payment'], 1, 'Incorrect card completion count');
  // After abandonment, the second visit may reuse the pending payment or create one replacement.
  assert.ok(hits['thin-client-create-' + card + '-card-payment'] <= cardVisits, 'Unexpected card creation');
  if (card === 'hearing') {
    assert.ok(hits['thin-client-initiated-hearing-card-payment-status'] >= cardVisits, 'Missing pending hearing payment');
  }
}

function verifyTraffic(row, claim, events, summary) {
  const profile = setupProfiles[row.setup];
  const {families, card, cardVisits, allowed} = expectedTraffic(row);
  const services = new Map(), documents = new Map(), payments = new Set();
  let payment, pending = false, visits = 0, confirmed = false, completed = false, application;
  const hits = summary.mappings = {};
  if (row.boundary === 'evidence') {
    summary.setupPdfIssued = false;
    summary.jpegAttached = false;
  }
  for (const {stubMapping, request, response} of events) {
    const name = stubMapping?.name;
    assert.ok(allowed.has(name), 'Unexpected mock operation');
    const expected = name.startsWith('thin-client-create-') ? 201 :
      name === 'thin-client-complete-card-payment' ? 303 : name === 'thin-client-case-document-delete' ? 204 : 200;
    assert.equal(response.status, expected, 'Unexpected mock response');
    hits[name] = (hits[name] || 0) + 1;
    if (name === 'thin-client-claim-issue-fee' || name === row.feeLookup) {
      const amounts = new URL(request.url, 'https://wiremock.invalid').searchParams.getAll('amount_or_volume');
      assert.ok(amounts.length === 1 && /^\d+(?:\.\d{1,2})?$/.test(amounts[0]) &&
        Number(amounts[0]) === (row.claimAmount ?? profile.claimAmount), 'Wrong claim amount in fee lookup');
    } else if (name === 'thin-client-create-service-request') {
      const body = json(request);
      const ref = json(response).service_request_reference;
      const family = families[services.size];
      assert.ok(family && ref && !services.has(ref), 'Extra or reused service request');
      const fees = body.fees.map(fee => [fee.code, fee.calculated_amount, fee.version, fee.volume]);
      if (family === 'general-application') {
        application = body.ccd_case_number;
        assert.ok(hits['thin-client-general-application-fee'] && application !== claim.id && body.case_reference === application);
        assert.deepEqual(fees, [['FEE0442', 126, '1', 1]]);
      } else {
        assert.ok(body.ccd_case_number === claim.id && (!claim.legacy || body.case_reference === claim.legacy), 'Wrong case');
        if (family === 'claim') {
          assert.ok(!profile.lookup || hits['thin-client-claim-issue-fee'], 'Service before issue fee');
          assert.ok(!hits[row.feeLookup] && (row.setup !== 'specified' || ref === claim.issue), 'Wrong claim service');
          assert.deepEqual(fees, profile.issue);
        } else {
          assert.ok(hits[row.feeLookup] && ref === claim.hearing, 'Wrong hearing service or order');
          assert.deepEqual(fees, [row.feeLookup.includes('fast-track') ? ['FEE0444', 619, '1', 1] : ['FEE0223', 123, '8', 1]]);
        }
      }
      services.set(ref, family);
    } else if (name === 'thin-client-case-document-upload') {
      const [doc] = json(response).documents;
      const id = doc._links.self.href.split('/').pop();
      assert.ok(id && doc.hashToken === 'token-' + id && !documents.has(id), 'Invalid issued document');
      documents.set(id, doc.mimeType?.split(';')[0].trim().toLowerCase());
      // The SDO can also produce a PDF. Only credit the opposing party's setup document.
      if (row.boundary === 'evidence' && id === claim.evidenceId && documents.get(id) === 'application/pdf') {
        summary.setupPdfIssued = true;
      }
    } else if (name === 'thin-client-attach-documents-to-case') {
      const body = json(request);
      assert.ok(body.caseId === (body.caseTypeId === 'CIVIL' ? claim.id : application), 'Wrong document owner');
      for (const pair of body.documentHashTokens) {
        assert.ok(documents.has(pair.id) && pair.hashToken === 'token-' + pair.id, 'Attachment before upload or wrong token');
        // The setup helpers upload PDFs. All three browser evidence journeys also upload a JPEG.
        if (summary.setupPdfIssued && body.caseTypeId === 'CIVIL' && documents.get(pair.id) === 'image/jpeg') {
          summary.jpegAttached = true;
        }
      }
    } else if (name.startsWith('thin-client-case-document-')) {
      assert.ok(documents.has(request.url.split(/[/?]/)[3]), 'Unknown document');
    } else if (name === 'thin-client-create-' + card + '-card-payment') {
      if (card === 'general-application') {
        assert.ok(new URL(json(request)['return-url']).pathname ===
          '/general-application/payment-confirmation/' + claim.id + '/gaid/' + application, 'Wrong GA parent or application');
      }
      assert.ok(services.get(request.url.split('/')[2]) === card &&
        (!payment || (card === 'hearing' && payments.size === 1 && visits === 1 && !confirmed)), 'Unexpected card creation');
      payment = json(response).payment_reference;
      assert.ok(payment && !payments.has(payment));
      payments.add(payment);
      pending = false;
    } else if (name.endsWith('-card-payment-status')) {
      assert.ok(payment && request.url.split('/')[2] === payment && name.includes('-successful-') === completed, 'Invalid status order');
      pending = !completed;
    } else if (name.includes('-card-')) {
      const query = new URL(request.url, 'https://wiremock.invalid').searchParams;
      assert.ok(payment && query.get('payment_ref') === payment && !completed, 'Wrong card payment');
      if (name === 'thin-client-card-entry-page') {
        assert.ok(card !== 'hearing' || pending, 'Missing pending hearing payment');
        pending = false;
        visits++;
        assert.ok(!confirmed && visits <= cardVisits, 'Unexpected card visit');
      } else if (name === 'thin-client-confirm-card-payment-page') {
        assert.ok(!confirmed && visits === cardVisits, 'Missing card entry');
        confirmed = true;
      } else {
        assert.ok(confirmed, 'Completion before confirmation');
        completed = true;
      }
    }
  }
  assert.equal(services.size, families.length, 'Missing service request');
  if (row.boundary === 'evidence') {
    assert.ok(summary.setupPdfIssued, 'Missing setup PDF upload');
    assert.ok(summary.jpegAttached, 'Missing JPEG evidence attachment');
  }
  verifyMappingCounts(row, hits);
}

module.exports = {baselineCursor, comparisonJournal, verifyMappingCounts, verifyTraffic};
