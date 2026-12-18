import {Request} from 'express';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('sessionUtils');

export const SESSION_SAVE_FAILED_MESSAGE = 'Session could not be saved';

export const saveSession = (req: Request): Promise<void> => new Promise((resolve, reject) => {
  const rejectWithSanitisedError = (error: NodeJS.ErrnoException): void => {
    logger.error(`Session save failed (name=${error.name}, code=${error.code ?? 'none'})`);
    reject(new Error(SESSION_SAVE_FAILED_MESSAGE));
  };

  try {
    req.session.save((error?: NodeJS.ErrnoException) => {
      if (error) {
        rejectWithSanitisedError(error);
        return;
      }
      resolve();
    });
  } catch (error) {
    rejectWithSanitisedError(error);
  }
});
