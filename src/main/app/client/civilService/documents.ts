import type {AxiosError, AxiosHeaderValue} from 'axios';
import {AssertionError} from 'node:assert';
import type {Readable} from 'node:stream';
import type {AppRequest} from 'common/models/AppRequest';
import {
  CIVIL_SERVICE_DOWNLOAD_DOCUMENT_URL,
  CIVIL_SERVICE_UPLOAD_DOCUMENT_URL,
  CIVIL_SERVICE_DELETE_DOCUMENT_URL,
} from '../civilServiceUrls';
import type {CaseDocument} from 'common/models/document/caseDocument';
import {FileResponse} from 'common/models/FileResponse';
import {FileStreamResponse} from 'common/models/FileStreamResponse';
import type {FileUpload} from 'models/caseProgression/fileUpload';
import {executeRequest} from 'client/common/civilServiceRequest';
import {CivilServiceTransport, authenticatedGet, logger} from './transport';

const getResponseHeaderValue = (header: AxiosHeaderValue | undefined): string => {
  if (typeof header === 'string') {
    return header;
  }
  if (typeof header === 'number' || typeof header === 'boolean') {
    return header.toString();
  }
  if (Array.isArray(header)) {
    return header.join(', ');
  }
  return '';
};

export async function uploadDocument(
  transport: CivilServiceTransport,
  req: AppRequest,
  file: FileUpload,
): Promise<CaseDocument> {
  const formData = new FormData();
  const binaryContent: ArrayBuffer = file.buffer instanceof Buffer
    ? Uint8Array.from(file.buffer).buffer
    : file.buffer as ArrayBuffer;
  formData.append('file', new Blob([binaryContent]), file.originalname);
  const response = await executeRequest(
    () => transport.client.post(CIVIL_SERVICE_UPLOAD_DOCUMENT_URL, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'Authorization': `Bearer ${req.session?.user?.accessToken}`,
      },
    }),
    `Error when uploading document, error - req.params.id - ${req.params.id}`,
  );
  if (!response.data) {
    throw new AssertionError({message: 'Document upload unsuccessful.'});
  }
  if (response.data instanceof Uint8Array) {
    const decoder = new TextDecoder('utf-8');
    const decodedString = decoder.decode(response.data);
    return JSON.parse(decodedString) as CaseDocument;
  }
  return response.data as CaseDocument;
}

export async function deleteDocument(transport: CivilServiceTransport, req: AppRequest, documentId: string): Promise<void> {
  await executeRequest(
    () => transport.client.delete(CIVIL_SERVICE_DELETE_DOCUMENT_URL.replace(':documentId', documentId), transport.getConfig(req)),
    `Error when deleting document, - documentId- ${documentId}`,
  );
}

export async function retrieveDocument(transport: CivilServiceTransport, req: AppRequest, documentId: string) {
  const response = await authenticatedGet(
    transport,
    CIVIL_SERVICE_DOWNLOAD_DOCUMENT_URL.replace(':documentId', documentId),
    req,
    `Error when retrieving document, - documentId- ${documentId}`,
  );

  return new FileResponse(getResponseHeaderValue(response.headers['content-type']),
    getResponseHeaderValue(response.headers['original-file-name']),
    response.data as Buffer);
}

export async function retrieveDocumentStream(
  transport: CivilServiceTransport,
  req: AppRequest,
  documentId: string,
): Promise<FileStreamResponse> {
  // Stream rather than buffer: documents can be up to 1GB, which would not fit in the pod's memory
  const response = await executeRequest(
    () => transport.client.get<Readable>(
      CIVIL_SERVICE_DOWNLOAD_DOCUMENT_URL.replace(':documentId', documentId),
      {...transport.getConfig(req), responseType: 'stream'},
    ),
    (err) => {
      logger.error(`Error when retrieving document, - documentId- ${documentId}`);
      // The error body is an unread stream; destroy it so the connection to civil-service is released
      (err as AxiosError<Readable>)?.response?.data?.destroy?.();
    },
  );

  return new FileStreamResponse(getResponseHeaderValue(response.headers['content-type']),
    getResponseHeaderValue(response.headers['original-file-name']),
    getResponseHeaderValue(response.headers['content-length']),
    response.data);
}
