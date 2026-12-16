import { Response, NextFunction } from 'express';
import { constructResponseUrlWithIdParams } from 'common/utils/urlFormatter';
import {SESSION_EXTEND_URL} from 'routes/common/urls';
import {QM_SHARE_QUERY_CONFIRMATION} from 'routes/features/queryManagement/urls';
import { AppRequest } from 'models/AppRequest';

export const shareQueryConfirmationGuard = (req: AppRequest, res: Response, next: NextFunction): void => {
  try {
    const claimId = req.params.id;

    if (!req.session?.qmShareConfirmed) {
      res.redirect(constructResponseUrlWithIdParams(claimId, QM_SHARE_QUERY_CONFIRMATION));
    } else {
      next();
    }
  } catch (error) {
    next(error);
  }
};

export const clearShareQuerySessionIfLeftJourney = (req: AppRequest, res: Response, next: NextFunction): void => {
  const allowedJourneyPaths = ['/share-query', '/create-query', '/create-query-cya', '/back', '/confirmation'];
  const pathOnly = req.originalUrl.split('?')[0];
  // Background session extension must not clear query sharing confirmation.
  const isInJourney = pathOnly === SESSION_EXTEND_URL ||
    allowedJourneyPaths.some(path => pathOnly.includes(path));

  if (!isInJourney && req.session?.qmShareConfirmed) {
    delete req.session.qmShareConfirmed;
  }
  next();
};
