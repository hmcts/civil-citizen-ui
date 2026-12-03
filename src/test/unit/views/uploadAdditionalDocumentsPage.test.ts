import {app} from '../../../main/app';
import {GenericForm} from 'form/models/genericForm';
import {UploadAdditionalDocument} from 'models/generalApplication/UploadAdditionalDocument';
import {createUploadOneFileError} from 'common/utils/fileUploadUtils';
import {JSDOM} from 'jsdom';
import {getContinueWithoutDocumentsErrors} from 'services/features/generalApplication/additionalDocumentService';

jest.mock('../../../main/modules/oidc');
jest.mock('../../../main/modules/draft-store');

describe('GA upload additional documents page', () => {
  const renderPage = (form = new GenericForm(new UploadAdditionalDocument())): Promise<string> => new Promise((resolve, reject) => app.render(
    'features/generalApplication/additionalDocuments/upload-additional-documents',
    {
      t: (key: string) => key,
      form,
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

  it('shows the upload at least one file error next to the file upload as well as in the summary', async () => {
    const html = await renderPage(new GenericForm(new UploadAdditionalDocument(), createUploadOneFileError()));
    const page = new JSDOM(html).window.document;

    expect(page.querySelector('.govuk-error-summary')?.textContent).toContain('ERRORS.GENERAL_APPLICATION.UPLOAD_ONE_FILE');
    expect(page.querySelector('#selectedFile-error')?.textContent).toContain('ERRORS.GENERAL_APPLICATION.UPLOAD_ONE_FILE');
    expect(page.querySelector('#typeOfDocument-error')).toBeNull();
  });

  it('shows the type of document and upload errors next to their fields and in the summary, in page order', async () => {
    const html = await renderPage(new GenericForm(new UploadAdditionalDocument(), getContinueWithoutDocumentsErrors('')));
    const page = new JSDOM(html).window.document;

    expect([...page.querySelectorAll('.govuk-error-summary__list li')].map((item) => item.textContent.trim())).toEqual([
      'ERRORS.GENERAL_APPLICATION.TYPE_OF_DOC',
      'ERRORS.GENERAL_APPLICATION.UPLOAD_ONE_FILE',
    ]);
    expect(page.querySelector('#typeOfDocument-error')?.textContent).toContain('ERRORS.GENERAL_APPLICATION.TYPE_OF_DOC');
    expect(page.querySelector('#selectedFile-error')?.textContent).toContain('ERRORS.GENERAL_APPLICATION.UPLOAD_ONE_FILE');
  });

  it('keeps the type of document the user entered', async () => {
    const typedDocument = new UploadAdditionalDocument();
    typedDocument.typeOfDocument = 'Witness statement';
    const html = await renderPage(new GenericForm(typedDocument, createUploadOneFileError()));
    const page = new JSDOM(html).window.document;

    expect((page.getElementById('typeOfDocument') as HTMLInputElement).value).toBe('Witness statement');
  });
});
