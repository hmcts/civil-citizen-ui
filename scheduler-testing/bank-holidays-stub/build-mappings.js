#!/usr/bin/env node
// Builds mappings.json for the WireMock bank holiday stub.
// Usage: node build-mappings.js [--from <saved gov.uk bank-holidays.json>]
const fs = require('fs');
const path = require('path');

const GOV_UK_URL = 'https://www.gov.uk/bank-holidays.json';
const DIVISION = 'england-and-wales';

const args = process.argv.slice(2);
const fromIndex = args.indexOf('--from');
const fromFile = fromIndex >= 0 ? args[fromIndex + 1] : undefined;
if (fromIndex >= 0 && !fromFile) {
  console.error('--from needs a file path');
  process.exit(1);
}

const loadCalendar = async () => {
  if (fromFile) {
    return JSON.parse(fs.readFileSync(fromFile, 'utf8'));
  }
  const response = await fetch(GOV_UK_URL);
  if (!response.ok) {
    throw new Error(`GET ${GOV_UK_URL} returned ${response.status}`);
  }
  return response.json();
};

const withFakeDates = (calendar, dates) => {
  const copy = JSON.parse(JSON.stringify(calendar));
  const division = copy[DIVISION];
  const existing = new Set(division.events.map(event => event.date));
  dates.filter(date => !existing.has(date)).forEach(date => {
    division.events.push({title: 'Test holiday', date, notes: '', bunting: true});
  });
  division.events.sort((a, b) => a.date.localeCompare(b.date));
  return copy;
};

const main = async () => {
  const profiles = JSON.parse(fs.readFileSync(path.join(__dirname, 'profiles.json'), 'utf8'));
  const calendar = await loadCalendar();
  const mappings = Object.entries(profiles).map(([name, dates]) => {
    if (!/^[a-z0-9-]+$/.test(name)) {
      throw new Error(`Profile name "${name}" must be lower case letters, numbers and dashes`);
    }
    dates.forEach(date => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error(`Profile ${name}: "${date}" is not YYYY-MM-DD`);
      }
    });
    return {
      request: {method: 'GET', url: `/${name}/bank-holidays.json`},
      response: {
        status: 200,
        headers: {'Content-Type': 'application/json'},
        jsonBody: withFakeDates(calendar, dates),
      },
    };
  });
  const out = path.join(__dirname, 'mappings.json');
  fs.writeFileSync(out, JSON.stringify({mappings}, null, 2));
  console.log(`Wrote ${mappings.length} profiles to ${out}: ${Object.keys(profiles).join(', ')}`);
};

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
