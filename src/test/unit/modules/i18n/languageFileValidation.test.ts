import fs from 'fs';
import path from 'path';
import {LOCALES_DIR, listNamespaces, loadLocale, readNamespace} from '../../../utils/i18nLocales';
import {namespaces} from '../../../../main/modules/i18n';

const en = loadLocale('en');
const cy = loadLocale('cy');

const getTypedKeys = Object.keys as <T extends object>(obj: T) => Array<keyof T>;

const getKeys = (obj: object, prefix = ''): string[] =>
  getTypedKeys(obj).reduce((res: string[], el) => {
    if(Array.isArray(obj[el])) {
      return res;
    } else if( typeof obj[el] === 'object' && obj[el] !== null ) {
      return [...res, ...getKeys(obj[el], prefix + el + '.')];
    }
    return [...res, prefix + el];
  }, []);

describe('Compare language file structure', () => {
  it('should have the same translation keys in both language files', () => {
    // Given the english and welsh language translation files
    // When all translation keys are extracted
    const allEnKeys = getKeys(en);
    const allCyKeys = getKeys(cy);

    // Then the same translation keys should appear in the same sections, in alphabetical order
    expect(allEnKeys.length).toEqual(allCyKeys.length);
    expect(allEnKeys).toEqual(allCyKeys);
  });
});

describe('Namespaced language files', () => {
  it('should have the same namespace files for english and welsh', () => {
    expect(listNamespaces('cy')).toEqual(listNamespaces('en'));
    expect(listNamespaces('en').length).toBeGreaterThan(0);
  });

  it('should register every namespace file with the i18n loader', () => {
    expect(namespaces).toEqual(listNamespaces('en'));
  });

  it.each(listNamespaces('en'))('should have the same keys and line count in the en and cy %s.json files', namespace => {
    expect(getKeys(readNamespace('cy', namespace))).toEqual(getKeys(readNamespace('en', namespace)));
    const lineCount = (lng: string) => fs.readFileSync(path.join(LOCALES_DIR, lng, `${namespace}.json`), 'utf8').split('\n').length;
    expect(lineCount('cy')).toEqual(lineCount('en'));
  });

  it('should not define the same translation key in more than one namespace file', () => {
    expect(() => loadLocale('en')).not.toThrow();
    expect(() => loadLocale('cy')).not.toThrow();
  });
});
