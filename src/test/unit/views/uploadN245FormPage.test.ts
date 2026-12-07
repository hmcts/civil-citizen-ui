import {app} from '../../../main/app';
import {GenericForm} from 'form/models/genericForm';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {JSDOM} from 'jsdom';

jest.mock('../../../main/modules/oidc');
jest.mock('../../../main/modules/draft-store');

describe('GA upload N245 form page', () => {
  const renderPage = (documentName?: string, documentId?: string): Promise<Document> => new Promise((resolve, reject) => app.render(
    'features/generalApplication/upload-n245-form',
    {
      t: (key: string) => key,
      form: new GenericForm(new UploadGAFiles()),
      contentList: [],
      documentName,
      documentId,
      cancelUrl: '/cancel',
      backLinkUrl: '/back',
    },
    (error, html) => error ? reject(error) : resolve(new JSDOM(html).window.document),
  ));

  it('shows the uploaded N245 like the other upload pages, with a tick and a delete button', async () => {
    const page = await renderPage('N245 form.pdf', 'b1f6c8a4-5d2e-4c3a-9f1e-2a7b8c9d0e1f');

    expect(page.querySelector('h2.govuk-heading-s')?.textContent.trim()).toBe('PAGES.UPLOAD_DOCUMENTS.UPLOADED_FILE');
    expect(page.querySelector('.app-uploaded-file')?.textContent.trim()).toBe('N245 form.pdf');
    expect(page.querySelector('button[value="deleteFile[0][b1f6c8a4-5d2e-4c3a-9f1e-2a7b8c9d0e1f]"]')).not.toBeNull();
  });

  it('says no file is uploaded before the user uploads the N245', async () => {
    const page = await renderPage();

    expect(page.querySelector('h2.govuk-heading-s')?.textContent.trim()).toBe('PAGES.UPLOAD_DOCUMENTS.UPLOADED_FILE');
    expect(page.querySelector('.govuk-summary-list')?.textContent).toContain('PAGES.UPLOAD_DOCUMENTS.NO_FILE_UPLOADED');
    expect(page.querySelector('.app-uploaded-file')).toBeNull();
    expect(page.querySelector('button[value^="deleteFile"]')).toBeNull();
  });
});
