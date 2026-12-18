import {Express} from 'express';
import {i18n} from 'i18next';
import fs from 'fs';
import path from 'path';

const i18next = require('i18next');
const i18nextMiddleware = require('i18next-http-middleware');
const Backend = require('i18next-fs-backend');

const localesDir = path.join(__dirname, 'locales');

// Search all locale files for a key, so existing keys like t('PAGES.QM.CONFIRMATION_PAGE.TITLE') keep working.
export const namespaces: string[] = fs.readdirSync(path.join(localesDir, 'en'))
  .filter(file => file.endsWith('.json'))
  .map(file => path.basename(file, '.json'))
  .sort((a, b) => a.localeCompare(b));

const options = {
  backend: {
    loadPath: path.join(localesDir, '{{lng}}', '{{ns}}.json'),
  },
  detection: {
    order: ['querystring', 'cookie'],
    lookupQuerystring: 'lang',
    lookupCookie: 'lang',
    caches: ['cookie'],
    cookieSecure: true,
    cookieHttpOnly: true,
  },
  ns: namespaces,
  defaultNS: 'common',
  fallbackNS: namespaces,
  fallbackLng: 'en',
  supportedLngs: ['en', 'cy'],
  load: 'languageOnly',
  skipOnVariables: true,
};

export class I18Next {
  static enableFor(app: Express): i18n {
    i18next
      .use(Backend)
      .use(i18nextMiddleware.LanguageDetector)
      .init(options);

    app.use(i18nextMiddleware.handle(i18next));
    return i18next;
  }
}
