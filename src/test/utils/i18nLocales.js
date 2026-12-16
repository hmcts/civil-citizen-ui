// Test helper: loads the namespaced locale files (src/main/modules/i18n/locales/<lng>/<namespace>.json)
// and merges them into one translation tree, the same shape the old single en.json / cy.json files had.
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../main/modules/i18n/locales');

function listNamespaces(lng) {
  return fs.readdirSync(path.join(LOCALES_DIR, lng))
    .filter(file => file.endsWith('.json'))
    .map(file => path.basename(file, '.json'))
    .sort((a, b) => a.localeCompare(b));
}

function readNamespace(lng, namespace) {
  return JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, lng, `${namespace}.json`), 'utf8'));
}

function mergeInto(target, source, keyPath) {
  for (const key of Object.keys(source)) {
    const fullKey = keyPath ? `${keyPath}.${key}` : key;
    const value = source[key];
    if (value !== null && typeof value === 'object') {
      if (target[key] === undefined) {
        target[key] = {};
      } else if (typeof target[key] !== 'object') {
        throw new Error(`Translation key ${fullKey} is defined in more than one namespace file`);
      }
      mergeInto(target[key], value, fullKey);
    } else if (target[key] !== undefined) {
      throw new Error(`Translation key ${fullKey} is defined in more than one namespace file`);
    } else {
      target[key] = value;
    }
  }
  return target;
}

/**
 * @param {string} lng 'en' or 'cy'
 * @returns {any} all namespaces of the language merged into one translation object
 */
function loadLocale(lng) {
  return listNamespaces(lng).reduce((merged, namespace) => mergeInto(merged, readNamespace(lng, namespace), ''), {});
}

module.exports = {LOCALES_DIR, listNamespaces, readNamespace, loadLocale};
