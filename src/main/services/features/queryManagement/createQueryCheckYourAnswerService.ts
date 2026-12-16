import {Claim} from 'models/claim';
import {summaryRow, summaryRowHtml, summaryRowWithTextValue, SummaryRow} from 'models/summaryList/summaryList';
import {t} from 'i18next';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {CASE_DOCUMENT_VIEW_URL, QM_FOLLOW_UP_MESSAGE, QUERY_MANAGEMENT_CREATE_QUERY} from 'routes/urls';
import {CreateQuery, UploadQMAdditionalFile} from 'models/queryManagement/createQuery';
import {AppRequest} from 'models/AppRequest';
import {CaseQueries, FormDocument} from 'models/queryManagement/caseQueries';
import {YesNo, YesNoUpperCamelCase} from 'form/models/yesNo';
import {documentIdExtractor} from 'common/utils/stringUtils';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {v4 as uuidV4} from 'uuid';
import {formatDateToFullDate} from 'common/utils/dateUtils';
import {escapeHtml} from 'common/utils/escapeHtml';
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

export const getSummarySections = (claimId: string, claim: Claim, lng: string, isFollowUpQuery:boolean, queryId = ''): SummaryRow[] | null => {
  if (isFollowUpQuery) {
    const followUpQuery = claim.queryManagement?.sendFollowUpQuery;
    if (!followUpQuery) {
      return null;
    }
    return [
      ...getMessageDescription(followUpQuery.messageDetails, claimId, lng, isFollowUpQuery,queryId),
      ...getUploadedFiles(followUpQuery.uploadedFiles, claimId, lng, isFollowUpQuery, queryId),
    ];
  }

  const createQuery = claim.queryManagement?.createQuery;
  if (!createQuery) {
    return null;
  }
  return [
    ...getMessageSubject(createQuery.messageSubject, claimId, lng),
    ...getMessageDescription(createQuery.messageDetails, claimId, lng, isFollowUpQuery, queryId),
    ...getMessageAboutHearing(createQuery.isHearingRelated, claimId, lng),
    ...getHearingDate(createQuery.isHearingRelated, createQuery.date, claimId, lng),
    ...getUploadedFiles(createQuery.uploadedFiles, claimId, lng, isFollowUpQuery, queryId),
  ];
};

const getMessageSubject = (subject: string, claimId: string, lng: string) => {
  return [summaryRowWithTextValue(
    t('PAGES.QM.SEND_MESSAGE_CYA.MESSAGE_SUBJECT', {lng}),
    subject,
    withFragment(constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY), 'messageSubject'),
    t('COMMON.BUTTONS.CHANGE', {lng}))];
};

const getMessageDescription = (messageDetails: string, claimId: string, lng: string, isFollowUp: boolean, queryId: string) => {
  if (isFollowUp) {
    return [summaryRowWithTextValue(
      t('PAGES.QM.SEND_MESSAGE_CYA.MESSAGE_DETAILS', {lng}),
      messageDetails,
      withFragment(constructResponseUrlWithIdParams(claimId, QM_FOLLOW_UP_MESSAGE).replace(':queryId', queryId), 'messageDetails'),
      t('COMMON.BUTTONS.CHANGE', {lng}))];
  }

  return [summaryRowWithTextValue(
    t('PAGES.QM.SEND_MESSAGE_CYA.MESSAGE_DETAILS', {lng}),
    messageDetails,
    withFragment(constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY), 'messageDetails'),
    t('COMMON.BUTTONS.CHANGE', {lng}))];
};

const getMessageAboutHearing = (aboutHearing: string, claimId: string, lng: string) => {
  return [summaryRow(
    t('PAGES.QM.SEND_MESSAGE_CYA.MESSAGE_ABOUT_HEARING', {lng}),
    yesNoFormatter4(aboutHearing as YesNo, lng),
    withFragment(constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY), 'isHearingRelated'),
    t('COMMON.BUTTONS.CHANGE', {lng}))];
};

const yesNoFormatter4 = (yesNo: YesNo, lng: string): string => t(`COMMON.VARIATION_4.${yesNo.toUpperCase()}`, {lng});

const getHearingDate = (hearingRelated: string, hearingDate: Date, claimId: string, lng: string) => {
  if (hearingRelated === YesNo.YES) {
    return [summaryRow(
      t('PAGES.QM.SEND_MESSAGE_CYA.MESSAGE_HEARING_DATE', {lng}),
      formatDateToFullDate(hearingDate, lng),
      withFragment(constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY), 'day'),
      t('COMMON.BUTTONS.CHANGE', {lng}))];
  } else return [];
};

const getUploadedFiles = (uploadedFiles: UploadQMAdditionalFile[], claimId: string, lng: string, isFollowUp: boolean, queryId: string) => {
  if (isFollowUp){
    return [summaryRowHtml(
      t('PAGES.QM.SEND_MESSAGE_CYA.ATTACHMENTS', {lng}),
      buildDocLink(uploadedFiles, claimId, lng),
      withFragment(constructResponseUrlWithIdParams(claimId, QM_FOLLOW_UP_MESSAGE).replace(':queryId', queryId), 'selectedFile'),
      t('COMMON.BUTTONS.CHANGE', {lng}))];
  }
  return [summaryRowHtml(
    t('PAGES.QM.SEND_MESSAGE_CYA.ATTACHMENTS', {lng}),
    buildDocLink(uploadedFiles, claimId, lng),
    withFragment(constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY), 'selectedFile'),
    t('COMMON.BUTTONS.CHANGE', {lng}))];
};

const withFragment = (url: string, fragment: string): string => {
  return `${url}#${fragment}`;
};

const queryPartyName = (claim: Claim): string =>
  claim.isClaimant() ? claim.getClaimantFullName() : claim.getDefendantFullName();

const appendFollowUpQuery = (claim: Claim, queries: CaseQueries, req: AppRequest, createdOn: string): void => {
  const followUpQuery = claim.queryManagement?.sendFollowUpQuery;
  if (!followUpQuery) {
    throw new Error('Follow up query draft not found.');
  }
  const parent = queries.caseMessages.find(query => query.value.id === followUpQuery.parentId);
  if (!parent) {
    throw new Error(`Parent query with ID ${followUpQuery.parentId} not found.`);
  }
  const hearingRelated = parent.value.isHearingRelated === 'Yes';
  queries.caseMessages.push({
    'id': uuidV4(),
    'value': {
      'parentId': parent.value.id,
      'id': uuidV4(),
      'body': followUpQuery.messageDetails,
      'name': queryPartyName(claim),
      'subject': parent.value.subject,
      'createdBy': req.session.user.id,
      'createdOn': createdOn,
      'attachments': getDocAttachments(followUpQuery.uploadedFiles),
      'isHearingRelated': hearingRelated ? YesNoUpperCamelCase.YES : YesNoUpperCamelCase.NO,
      'hearingDate': hearingRelated ? parent.value.hearingDate : undefined,
    },
  });
};

const appendNewQuery = (claim: Claim, queries: CaseQueries, req: AppRequest, createdOn: string): void => {
  const newQuery = claim.queryManagement?.createQuery;
  if (!newQuery) {
    throw new Error('Create query draft not found.');
  }
  const hearingRelated = newQuery.isHearingRelated === YesNo.YES;
  queries.caseMessages.push({
    'id': uuidV4(),
    'value': {
      'id': uuidV4(),
      'body': newQuery.messageDetails,
      'name': queryPartyName(claim),
      'subject': newQuery.messageSubject,
      'createdBy': req.session.user.id,
      createdOn,
      'attachments': getDocAttachments(newQuery.uploadedFiles),
      'isHearingRelated': hearingRelated ? YesNoUpperCamelCase.YES : YesNoUpperCamelCase.NO,
      'hearingDate': hearingRelated ? getStringDate(newQuery) : undefined,
    },
  });
};

export const createQuery = async (claim: Claim, updatedClaim: Claim, req: AppRequest, isFollowUpQuery: boolean) => {
  const queries: CaseQueries = updatedClaim.queries ?? {
    'partyName': 'All queries',
    'caseMessages': [],
  };
  const createdOn = new Date().toISOString();
  if (isFollowUpQuery) {
    appendFollowUpQuery(claim, queries, req, createdOn);
  } else {
    appendNewQuery(claim, queries, req, createdOn);
  }
  await civilServiceClient.submitQueryManagementRaiseQuery(req.params.id, {queries}, req).catch(error => {
    throw error;
  });
};

const getDocAttachments = (uploadedFiles: UploadQMAdditionalFile[]): FormDocument[] => {
  if (!uploadedFiles.length) {
    return [];
  }
  return uploadedFiles.map(file => ({
    value: {
      document_url: file.caseDocument.documentLink.document_url,
      document_filename: file.caseDocument.documentLink.document_filename,
      document_binary_url: file.caseDocument.documentLink.document_binary_url,
    },
  }));
};

const getStringDate = (query: CreateQuery): string => {
  const month = query.month.toString().padStart(2, '0');
  const day = query.day.toString().padStart(2, '0');
  return query.year + '-' + month + '-' + day;
};

const buildDocLink = (uploadedFiles: UploadQMAdditionalFile[], claimId: string, lng:string) => {
  let docLinks = '';
  if (uploadedFiles.length === 0) {
    return escapeHtml(t('PAGES.QM.SEND_MESSAGE_CYA.NO_DOCUMENTS_UPLOADED', {lng}));
  }
  uploadedFiles.forEach(doc => {
    const docUrl = `${CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId',
      documentIdExtractor(doc.caseDocument.documentLink.document_binary_url))}`;
    docLinks = docLinks + `<a class='govuk-link' href='${escapeHtml(docUrl)}' rel='noopener noreferrer' target='_blank'>${escapeHtml(doc.caseDocument.documentName)}</a><br>`;
  });
  return docLinks;
};
