import {Request, Response} from 'express';
import {setLanguage} from 'modules/i18n/languageService';

describe('Language service', () => {
  it.each([
    [{}, {}, 'en'],
    [{}, {lang: 'cy'}, 'cy'],
    [{lang: 'cy'}, {lang: 'en'}, 'cy'],
    [{lang: 'en'}, {lang: 'cy'}, 'en'],
  ])('sets the rendered HTML language for query %j and cookies %j',
    (query, cookies, expectedLanguage) => {
      const req = {query, cookies} as unknown as Request;
      const res = {locals: {}} as Response;
      const next = jest.fn();

      setLanguage(req, res, next);

      expect(res.locals.lang).toBe(expectedLanguage);
      expect(res.locals.htmlLang).toBe(expectedLanguage);
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith();
    });
});
