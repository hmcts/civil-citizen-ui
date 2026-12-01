import {app} from '../../../main/app';
import {GenericForm} from 'form/models/genericForm';
import {UploadAdditionalDocument} from 'models/generalApplication/UploadAdditionalDocument';

jest.mock('../../../main/modules/oidc');
jest.mock('../../../main/modules/draft-store');

describe('GA upload additional documents page', () => {
  const renderPage = (): Promise<string> => new Promise((resolve, reject) => app.render(
    'features/generalApplication/additionalDocuments/upload-additional-documents',
    {
      t: (key: string) => key,
      form: new GenericForm(new UploadAdditionalDocument()),
      formattedSummary: {summaryList: {rows: []}},
      cancelUrl: '/cancel',
      backLinkUrl: '/back',
    },
    (error, html) => error ? reject(error) : resolve(html),
  ));

  it('asks for the type of document before auto uploading and gives the script its error message', async () => {
    const html = await renderPage();

    expect(html).toContain('data-auto-upload-requires="typeOfDocument"');
    expect(html).toContain('data-auto-upload-requires-error="ERRORS.GENERAL_APPLICATION.TYPE_OF_DOC"');
  });
});
