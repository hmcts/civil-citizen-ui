import {
  CallbackError,
  CallbackErrorResponseBody,
  extractCallbackErrorMessages,
  extractCallbackOnlyMessage,
  extractCcdFieldErrors,
  extractCcdFieldMessagesWithoutId,
  isCallbackFieldValidationError,
} from 'client/common/error/callbackError';

describe('callbackError helpers', () => {
  describe('extractCallbackOnlyMessage', () => {
    it('returns callbackErrors only', () => {
      expect(extractCallbackOnlyMessage({
        callbackErrors: ['Business rule failed'],
        details: {field_errors: [{id: 'email', message: 'bad email'}]},
      })).toEqual(['Business rule failed']);
    });

    it('returns an empty array when body is missing', () => {
      expect(extractCallbackOnlyMessage()).toEqual([]);
    });
  });

  describe('extractCcdFieldErrors', () => {
    it('returns id and message for valid field_errors', () => {
      expect(extractCcdFieldErrors({
        details: {
          field_errors: [
            {id: 'respondent1.partyEmail', message: 'notanemail is not a valid Email address'},
          ],
        },
      })).toEqual([
        {id: 'respondent1.partyEmail', message: 'notanemail is not a valid Email address'},
      ]);
    });

    it('skips entries missing id or message', () => {
      expect(extractCcdFieldErrors({
        details: {
          field_errors: [
            {id: 'ok', message: 'valid'},
            {id: '', message: 'no id'},
            {id: 'missing-message'},
            {message: 'no id property'},
            {id: 'blank-message', message: ''},
          ],
        },
      })).toEqual([{id: 'ok', message: 'valid'}]);
    });

    it('returns an empty array when there are no field_errors', () => {
      expect(extractCcdFieldErrors({callbackErrors: ['only callback']})).toEqual([]);
      expect(extractCcdFieldErrors()).toEqual([]);
    });
  });

  describe('extractCcdFieldMessagesWithoutId', () => {
    it('returns messages for field_errors that have no usable id', () => {
      expect(extractCcdFieldMessagesWithoutId({
        details: {
          field_errors: [
            {id: 'ok', message: 'with id'},
            {id: '', message: 'empty id'},
            {message: 'no id property'},
            {id: 'blank-message', message: ''},
          ],
        },
      })).toEqual(['empty id', 'no id property']);
    });

    it('returns an empty array when every field error has an id or there are none', () => {
      expect(extractCcdFieldMessagesWithoutId({
        details: {field_errors: [{id: 'email', message: 'bad'}]},
      })).toEqual([]);
      expect(extractCcdFieldMessagesWithoutId()).toEqual([]);
    });
  });

  describe('extractCallbackErrorMessages', () => {
    it('merges callback and field messages as strings (legacy behaviour)', () => {
      expect(extractCallbackErrorMessages({
        callbackErrors: ['Business rule failed'],
        details: {
          field_errors: [{id: 'email', message: 'Invalid email'}],
        },
      })).toEqual(['Business rule failed', 'Invalid email']);
    });

    it('should return empty array when body is undefined', () => {
      expect(extractCallbackErrorMessages(undefined)).toEqual([]);
    });

    it('should return empty array when body has no errors', () => {
      expect(extractCallbackErrorMessages({})).toEqual([]);
    });

    it('should extract callbackErrors', () => {
      const body: CallbackErrorResponseBody = {
        callbackErrors: ['Business rule failed', 'Another error'],
      };

      expect(extractCallbackErrorMessages(body)).toEqual(['Business rule failed', 'Another error']);
    });

    it('should extract field_errors messages', () => {
      const body: CallbackErrorResponseBody = {
        details: {
          field_errors: [
            {id: 'email', message: 'Invalid email'},
            {id: 'date', message: 'Out of range'},
          ],
        },
      };

      expect(extractCallbackErrorMessages(body)).toEqual(['Invalid email', 'Out of range']);
    });

    it('should filter out missing or empty field error messages', () => {
      const body: CallbackErrorResponseBody = {
        details: {
          field_errors: [
            {id: 'a', message: 'Keep me'},
            {id: 'b'},
            {id: 'c', message: ''},
            {id: 'd', message: undefined},
          ],
        },
      };

      expect(extractCallbackErrorMessages(body)).toEqual(['Keep me']);
    });

    it('should treat missing callbackErrors as empty array', () => {
      const body: CallbackErrorResponseBody = {
        details: {
          field_errors: [{message: 'Only field'}],
        },
      };

      expect(extractCallbackErrorMessages(body)).toEqual(['Only field']);
    });

    it('should ignore CCD warnings when extracting actionable errors', () => {
      const body = {callbackErrors: ['Business rule failed'], callbackWarnings: ['Advisory only']};

      expect(extractCallbackErrorMessages(body)).toEqual(['Business rule failed']);
    });
  });

  describe('CallbackError', () => {
    it('uses the first callback message as Error.message when present', () => {
      const error = new CallbackError(['callback message'], [{id: 'email', message: 'field message'}]);
      expect(error.message).toBe('callback message');
      expect(error.callbackErrors).toEqual(['callback message']);
      expect(error.fieldErrors).toEqual([{id: 'email', message: 'field message'}]);
    });

    it('falls back to the first field message when callbackErrors is empty', () => {
      const error = new CallbackError([], [{id: 'email', message: 'Invalid email'}]);
      expect(error.message).toBe('Invalid email');
      expect(error.hasFieldErrors()).toBe(true);
    });

    it('should set name, status, and use first callback error as message', () => {
      const error = new CallbackError(['First error', 'Second error']);

      expect(error.name).toBe('CallbackError');
      expect(error.status).toBe(422);
      expect(error.message).toBe('First error');
      expect(error.callbackErrors).toEqual(['First error', 'Second error']);
      expect(error).not.toHaveProperty('callbackWarnings');
    });

    it('should default message when callbackErrors is empty', () => {
      const error = new CallbackError([]);

      expect(error.message).toBe('Unprocessable Entity');
      expect(error.callbackErrors).toEqual([]);
    });

    it('should default message when callbackErrors is nullish', () => {
      const error = new CallbackError(null as unknown as string[]);

      expect(error.message).toBe('Unprocessable Entity');
      expect(error.callbackErrors).toEqual([]);
    });
  });

  describe('isCallbackFieldValidationError', () => {
    it('is true for field-only CallbackErrors', () => {
      expect(isCallbackFieldValidationError(
        new CallbackError([], [{id: 'email', message: 'bad'}]),
      )).toBe(true);
    });

    it('is false for callback-only, mixed, or non-CallbackError values', () => {
      expect(isCallbackFieldValidationError(new CallbackError(['callback']))).toBe(false);
      expect(isCallbackFieldValidationError(
        new CallbackError(['callback'], [{id: 'email', message: 'bad'}]),
      )).toBe(false);
      expect(isCallbackFieldValidationError(new Error('nope'))).toBe(false);
    });
  });
});
