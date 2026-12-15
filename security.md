# Security Policy

## Purpose

This document outlines how security vulnerabilities should be reported for this
repository, and how civil-citizen-ui runs automated security checks.

HMCTS is committed to responsible vulnerability disclosure and to addressing
legitimate security issues in a timely and coordinated manner.

## Reporting a vulnerability

If you believe you have identified a security vulnerability in this repository, please report it by email to:

HMCTSVulnerabilityDisclosure@justice.gov.uk

This email address is the sole approved point of contact for vulnerability disclosures relating to HMCTS-owned repositories and services.

Please **do not** create public GitHub issues or pull requests to report security vulnerabilities.

## What to Include in a Report

When reporting a vulnerability, please provide as much of the following information as possible:

- The repository, service, or component affected
- A clear description of the vulnerability
- Steps required to reproduce the issue
- Any non-destructive proof of concept or exploitation details

Where available, the following additional information is helpful:

- The suspected vulnerability type (for example, an OWASP category)
- Relevant logs, screenshot or error messages

Reports do not need to be fully validated before submission. If you are unsure whether an issue is exploitable or security-relevant, you are still encouraged to report it.

## Responsible Disclosure Guidelines

When investigating or reporting a vulnerability affecting HMCTS systems, reporters must not:

- Break the law or breach applicable regulations
- Access unnecessary, excessive, or unrelated data
- Modify or delete data
- Perform denial-of-service or other disruptive testing
- Use high-intensity, invasive, or destructive scanning techniques
- Publicly disclose the vulnerability before it has been addressed
- Attempt social engineering, Phishing, or physical attacks
- Demand payment or compensation in exchange for disclosure

These guidelines are intended to protect users, services, and data while allowing good-faith security research.

## Bug Bounty

HMCTS does not operate a paid bug bounty programme.

## Code of Conduct

All contributors and reporters are expected to act in good faith and in accordance with applicable laws and professional standards.

## Scan approach — civil-citizen-ui

This section documents the security scan posture for civil-citizen-ui, including
the approach, suppressions and accepted residual risks. It was last reviewed in December 2026 after the first passive AAT baseline against master.

### ZAP (DAST)

- Nightly OWASP ZAP via `enableSecurityScan()` in `Jenkinsfile_nightly` against the deployed AAT `TEST_URL`
- **Passive** baseline by design (`.ci/security.sh` → `zap-baseline.py` and report:
  `functional-output/passivescan.html`). This deliberately overrides the shared
  library frontend default (`zap-full-scan.py` / active).
- Config artefacts:
  - `zap_hooks.py` — global **passive**-rule suppressions
  - `audit.json` — per-URL / fingerprint ignores

Unauthenticated passive ZAP mainly covers public and login-adjacent pages. Deep
IDAM-protected journeys are out of scope for the initial baseline; authenticated
scanning may be a follow-up.

#### First AAT baseline (master, December 2026)

Observed unauthenticated coverage on AAT was thin and expected: about five CUI
endpoints (all GET, largely 302 → IDAM) plus a small set of IDAM login/authorize
pages reached via redirects. Result: **0 High, 0 Medium, 1 Low, 2 Informational**.

| Alert | Plugin | Risk | Owner | Decision |
|-------|--------|------|-------|----------|
| Cookie No HttpOnly Flag (`lang`) | 10010 | Low | CUI | **Fix** — do not suppress; set HttpOnly on the i18next `lang` cookie unless client JS must read it |
| Non-Storable Content | 10049 | Informational | Mixed | **Accept** — CUI 302 redirects and IDAM `Cache-Control: no-store` are expected |
| Session Management Response Identified (`Idam.UI`) | 10112 | Informational | Upstream (IDAM) | **Accept** — ZAP helper noise; nothing for CUI to fix |

No rules were added to `zap_hooks.py` or `audit.json` from this run. Re-triage
if new High/Medium appear, or if Low findings change after the `lang` fix.

### Playwright api-security

Targeted checks under `playwright/tests/api-security/` cover injection,
response hardening (headers, CORS, error handling), payment-session access
control, and platform endpoints (health, Express regression). Playwright
api-security covers those specific risks; ZAP remains the broad scanner for
unanticipated findings with less first-run triage noise than an active scan.

The suite runs on PR preview via `runPreviewSecurityDiagnostics()` in
`Jenkinsfile_CNP`, and is also run against AAT on a repeating
schedule (nightly / master).

### Response hardening headers

Application response hardening is applied via Helmet (`src/main/modules/helmet`),
including Referrer-Policy and Content-Security-Policy, plus Helmet defaults
(e.g. `X-Content-Type-Options`, frameguard / HSTS where configured).

Playwright specs under `playwright/tests/api-security/security-headers.spec.ts`
assert key headers on deployed environments.

### Cookie-related findings (ZAP 10010, 10054, 90033)

Civil-citizen-ui is a session-based citizen frontend and **does** set application cookies. Cookie alerts from ZAP must be triaged carefully:

- **App-owned session / nonce cookies** — treat as CUI responsibility; prefer
  fixing Secure / HttpOnly / SameSite in application config over suppressing
- **Upstream cookies** (e.g. Azure App Gateway `ARRAffinity*`, IDAM on proxied
  auth paths) — may be accepted as upstream ownership after review, then
  documented here and suppressed in `zap_hooks.py` / `audit.json`

**Open (first AAT run):** plugin **10010** on cookie `lang` (set by i18next language
detection with `cookieSecure: true` but without HttpOnly). Prefer enabling
HttpOnly in `src/main/modules/i18n` (and any `res.cookie('lang', …)` call sites)
rather than suppressing. Confirm language toggle still works if any client script
reads `document.cookie` for `lang`.

No cookie rules are globally suppressed.

### ZAP scan rule suppressions (`zap_hooks.py`)

`rules_to_ignore` remains empty after first-run triage. Informational IDAM / cache
alerts are accepted in prose below rather than suppressed, so genuine regressions
stay visible. Add rule IDs only when a finding is confirmed noise for the whole
app, with a one-line justification in this table:

| Rule | Name | Justification |
|------|------|---------------|
| — | — | None yet |

Prefer fixing CUI issues over suppressing. Use `audit.json` for one-off
false positives on a single URL.

### ZAP per-URL ignores (`audit.json`)

Per-URL ignores in audit.json cover specific endpoint + rule combinations that generate noise in an unauthenticated scan context. The file includes a _comment key pointing back to this document. Entries should be reviewed when endpoints are added or removed.

None yet as the first AAT run did not require per-URL ignores.

### Nightly force-green behaviour

`FORCE_GREEN_BUILD=true` skips ZAP (`enableSecurityScan`) and the Playwright
api-security nightly hooks, matching the existing functional-test escape hatch.
Use `SKIP_SECURITY_SCAN=true` to skip only ZAP while still running api-security.

### Accepted residual risks

- Unauthenticated ZAP does not exercise IDAM-protected citizen journeys, the
  AAT baseline largely sees redirects (CUI 3xx) and a few IDAM pages
- Playwright api-security only asserts scenarios covered by its specs; ZAP
  remains the broad scanner for unanticipated issues
- **10049 Non-Storable Content** — expected for auth redirects and IDAM
  `no-store` therefore not treated as a CUI defect
- **10112 Session Management Response Identified** — IDAM cookies (`Idam.UI`,
  `idam.request`), upstream informational alert, not a CUI vulnerability
- ZAP insight log error/warn counters can be reviewed if they grow or accompany new alerts, not treated as findings by themselves

## Further Reading

- https://www.ncsc.gov.uk/information/vulnerability-reporting
- https://www.gov.uk/help/report-vulnerability
