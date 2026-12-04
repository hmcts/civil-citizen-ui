import {AppRequest} from 'models/AppRequest';
import {YesNo} from 'form/models/yesNo';
import {
  APPLICATION_FEE_PAYMENT_CONFIRMATION_URL,
  GA_APPLY_HELP_WITH_FEE_SELECTION,
  GA_APPLY_HELP_WITH_FEES,
} from 'routes/urls';
import {constructResponseUrlWithIdAndAppIdParams} from 'common/utils/urlFormatter';
import {GenericYesNo} from 'form/models/genericYesNo';
import {Claim} from 'models/claim';
import {CivilServiceClient} from 'client/civilServiceClient';
import config from 'config';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {
  getClaimForGeneralApplication,
  saveGeneralApplicationCaseCache,
  saveGeneralApplicationClaim,
} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {
  getGaFeePaymentRedirectInformation, getGaFeePaymentStatus,
} from 'services/features/generalApplication/applicationFee/generalApplicationFeePaymentService';
import {ApplicationResponse} from 'models/generalApplication/applicationResponse';
import {
  getApplicationFromGAService,
} from 'services/features/generalApplication/generalApplicationService';
import {GaHelpWithFees} from 'models/generalApplication/gaHelpWithFees';
import {getDraftGAHWFDetails, saveDraftGAHWFDetails} from 'modules/draft-store/gaHwFeesDraftStore';
import {toGeneralApplication} from 'models/generalApplication/GeneralApplication';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {saveUserId} from 'modules/draft-store/paymentSessionStoreService';
import {getRouteParam, isUsablePathSegment} from 'common/utils/routeParamUtils';
import {FeeType} from 'form/models/helpWithFees/feeType';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('applicationFeeHelpSelectionService');
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);
const success = 'Success';
const failed = 'Failed';

export const getRedirectUrl = async (claimId: string, applyHelpWithFees: GenericYesNo, hwfPropertyName: keyof GaHelpWithFees, req: AppRequest): Promise<string> => {
  try {
    let redirectUrl;
    let generalApplicationId: string;
    const claim: Claim = await getClaimForGeneralApplication(claimId, req, true);
    if (req.query?.id) {
      const ccdClaim: Claim = await civilServiceClient.retrieveClaimDetails(claimId, <AppRequest>req);
      const ccdGeneralApplications = ccdClaim.generalApplications;
      const ga = ccdGeneralApplications?.find((ga: { id: string }) => ga.id === (req.query.id as string));
      generalApplicationId = ga?.value?.caseLink?.CaseReference;
      if (!generalApplicationId) {
        claim.paymentSyncError = true;
        await saveGeneralApplicationCaseCache(req, generateRedisKey(req), claim, true, req.session.user?.id);
        return req.originalUrl;
      }
    } else {
      generalApplicationId = getRouteParam(req, 'appId');
    }
    if (applyHelpWithFees.option === YesNo.NO) {
      let paymentRedirectInformation;
      if (isUsablePathSegment(claim.generalApplication?.applicationFeePaymentDetails?.paymentReference)){
        paymentRedirectInformation = claim.generalApplication.applicationFeePaymentDetails;
      } else {
        paymentRedirectInformation = await getGaFeePaymentRedirectInformation(generalApplicationId, req);
        claim.generalApplication = toGeneralApplication(claim.generalApplication);
        claim.generalApplication.applicationFeePaymentDetails = paymentRedirectInformation;
      }
      await saveGeneralApplicationClaim(req, generateRedisKey(req), claim, true, req.session.user?.id);
      await saveUserId(claimId, FeeType.GENERALAPPLICATION, req.session.user.id);
      try {
        const paymentReference = claim.generalApplication.applicationFeePaymentDetails?.paymentReference;
        if (!isUsablePathSegment(paymentReference)) {
          redirectUrl = paymentRedirectInformation?.nextUrl;
        } else {
          const paymentStatus = await getGaFeePaymentStatus(generalApplicationId, paymentReference, req);
          logger.info(`Existing payment status for application id ${generalApplicationId}: ${paymentStatus?.status}`);
          if (paymentStatus?.status === success) {
            logger.info(`Redirecting to claim fee payment confirmation url for claim id ${claimId}`);
            redirectUrl = constructResponseUrlWithIdAndAppIdParams(claimId, generalApplicationId, APPLICATION_FEE_PAYMENT_CONFIRMATION_URL);
          } else if (paymentStatus?.status === failed) {
            paymentRedirectInformation = await getGaFeePaymentRedirectInformation(generalApplicationId, req);
            logger.info(`New payment information requested after failed payment for application id ${generalApplicationId}`);
            if (!paymentRedirectInformation) {
              redirectUrl = req.originalUrl;
            } else {
              claim.generalApplication.applicationFeePaymentDetails = paymentRedirectInformation;
              await saveGeneralApplicationClaim(req, generateRedisKey(req), claim, true, req.session.user?.id);
              redirectUrl = paymentRedirectInformation?.nextUrl;
            }
          } else {
            redirectUrl = paymentRedirectInformation?.nextUrl;
          }
        }
      } catch (err: unknown) {
        logger.info(`Error retrieving payment status for application id ${generalApplicationId}`);
        redirectUrl = paymentRedirectInformation?.nextUrl;
      }
    } else {
      const gaHwFDetails = await getDraftGAHWFDetails(req, generalApplicationId + req.session.user?.id);
      if (req.query.appFee) {
        gaHwFDetails.applicationFee = <string>req.query.appFee;
      }
      (<GenericYesNo>gaHwFDetails[hwfPropertyName]) = applyHelpWithFees;
      const applicationResponse: ApplicationResponse = await getApplicationFromGAService(req, generalApplicationId);
      const isAdditionalFee = !!applicationResponse.case_data.generalAppPBADetails?.additionalPaymentServiceRef;
      if (isAdditionalFee) {
        const additionalFeePounds = convertToPoundsFilter(applicationResponse?.case_data?.generalAppPBADetails?.fee?.calculatedAmountInPence);
        gaHwFDetails.additionalFee = additionalFeePounds.toString();
      }
      await saveDraftGAHWFDetails(req, generalApplicationId + req.session.user?.id, gaHwFDetails);
      redirectUrl =  constructResponseUrlWithIdAndAppIdParams(claimId, generalApplicationId, GA_APPLY_HELP_WITH_FEES + '?additionalFeeTypeFlag='+ isAdditionalFee);
    }
    return redirectUrl;
  }
  catch (error) {
    logger.error(error);
    const reqClaimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(reqClaimId, req, true);
    let generalApplicationId: string;
    if (req.query?.id) {
      const ccdClaim: Claim = await civilServiceClient.retrieveClaimDetails(claimId, <AppRequest>req);
      const ccdGeneralApplications = ccdClaim.generalApplications;
      const ga = ccdGeneralApplications?.find((ga: { id: string }) => ga.id === (req.query.id as string));
      generalApplicationId = ga.value.caseLink.CaseReference;
    } else {
      generalApplicationId = getRouteParam(req, 'appId');
    }
    claim.paymentSyncError = true;
    await saveGeneralApplicationCaseCache(req, generateRedisKey(req), claim, true, req.session.user?.id);
    return constructResponseUrlWithIdAndAppIdParams(claimId, generalApplicationId, GA_APPLY_HELP_WITH_FEE_SELECTION);
  }
};
