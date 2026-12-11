import {Request} from 'express';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('sessionUtils');

export const SESSION_SAVE_FAILED_MESSAGE = 'Session could not be saved';

export const saveSession = (req: Request): Promise<void> => new Promise((resolve, reject) => {
  req.session.save((error?: NodeJS.ErrnoException) => {
    if (error) {
      logger.error(`Session save failed (name=${error.name}, code=${error.code ?? 'none'})`);
      reject(new Error(SESSION_SAVE_FAILED_MESSAGE));
      return;
    }
    resolve();
  });
});
