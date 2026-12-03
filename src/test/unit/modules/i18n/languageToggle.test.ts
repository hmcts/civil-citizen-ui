import {readFileSync} from 'fs';
import {runInNewContext} from 'vm';

const script = readFileSync(
  'src/main/assets/js/language-toggle.js', 'utf8',
);

describe('Browser language toggle', () => {
  it.each([
    ['en', 'cy', 'Cymraeg'],
    ['cy', 'en', 'English'],
    ['', 'cy', 'Cymraeg'],
  ])('switches from %s to %s without reading cookies',
    (lang, targetLang, expectedText) => {
      const link = {href: '', textContent: ''};

      const document = {
        documentElement: {lang},
        querySelector: jest.fn().mockReturnValue(link),
        addEventListener: jest.fn(
          (_event: string, callback: () => void) => callback(),
        ),
        get cookie() {
          throw new Error('Language toggle must not read cookies');
        },
      };

      runInNewContext(script, {
        document,
        window: {location: {search: '?page=2&index=0&lang=en'}},
        URLSearchParams,
      });

      const params = new URLSearchParams(link.href);
      expect(params.get('lang')).toBe(targetLang);
      expect(params.get('page')).toBe('2');
      expect(params.get('index')).toBe('0');
      expect(link.textContent).toBe(expectedText);
    });

  it('handles pages without a language toggle link', () => {
    const document = {
      querySelector: jest.fn().mockReturnValue(null),
      addEventListener: jest.fn(
        (_event: string, callback: () => void) => callback(),
      ),
    };

    expect(() => runInNewContext(script, {document})).not.toThrow();
  });
});
