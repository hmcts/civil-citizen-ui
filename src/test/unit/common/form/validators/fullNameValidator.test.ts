import {ValidationArguments} from 'class-validator';
import {FullNameValidator} from 'form/validators/fullNameValidator';

const string36charLong = 'This is a 36 char address aAbBcCdDeE';
const string35charLong = 'This is a 35 char address aAbBcCdDe';

describe('FullNameValidator', () => {
  const validator = new FullNameValidator();
  describe('judgment online validation', () => {
    it('should return true for a 35 char title', async () => {
      //Given
      const validationArguments: ValidationArguments = {
        constraints: ['nameLength', 'ERRORS.TEXT_TOO_MANY'], object: {nameLength: undefined}
        , property: 'title', targetName: '', value: ''};
      //When
      const result1 = await validator.validate(string35charLong, validationArguments);
      //Then
      expect(result1).toEqual(true);
    });
    it('should return true for a 70 char full name', async () => {
      //Given
      const validationArguments: ValidationArguments = {
        constraints: ['nameLength', 'ERRORS.TEXT_TOO_MANY'], object: {nameLength: 70}
        , property: '', targetName: '', value: 'text'};
      //When
      const result = await validator.validate(' ', validationArguments);
      //Then
      expect(result).toEqual(true);
    });

    it('should return false for a 36 char title', async () => {
      //Given
      const validationArguments: ValidationArguments = {
        constraints: ['nameLength', 'ERRORS.TEXT_TOO_MANY'], object: {nameLength: undefined}
        , property: 'title', targetName: '', value: ''};
      //When
      const result1 = await validator.validate(string36charLong, validationArguments);
      const defaultMessage = await validator.defaultMessage();
      //Then
      expect(result1).toEqual(false);
      expect(defaultMessage).toEqual('ERRORS.ENTER_VALID_TITLE');
    });
    it('should return false for a 71 char full name', async () => {
      //Given
      const validationArguments: ValidationArguments = {
        constraints: ['nameLength', 'ERRORS.TEXT_TOO_MANY'], object: {nameLength: 71}
        , property: 'firstName', targetName: '', value: 'text'};
      //When
      const result1 = await validator.validate(' ', validationArguments);
      const defaultMessage = await validator.defaultMessage();
      //Then
      expect(result1).toEqual(false);
      expect(defaultMessage).toEqual('ERRORS.TEXT_TOO_MANY');
    });
    it('should return empty string for default message when there are no error messages', () => {
      //Given
      const emptyValidator = new FullNameValidator();
      //When
      const defaultMessage = emptyValidator.defaultMessage();
      //Then
      expect(defaultMessage).toEqual('');
    });
    it('should return default messages in the order the fields were validated', async () => {
      //Given
      const orderedValidator = new FullNameValidator();
      const titleArguments: ValidationArguments = {
        constraints: ['nameLength', ' '], object: {nameLength: 71}
        , property: 'title', targetName: '', value: ''};
      const lastNameArguments: ValidationArguments = {
        constraints: ['nameLength', 'ERRORS.TEXT_TOO_MANY'], object: {nameLength: 71}
        , property: 'lastName', targetName: '', value: ''};
      //When
      await orderedValidator.validate(string36charLong, titleArguments);
      await orderedValidator.validate('lastName', lastNameArguments);
      //Then
      expect(orderedValidator.defaultMessage()).toEqual('ERRORS.ENTER_VALID_TITLE');
      expect(orderedValidator.defaultMessage()).toEqual('ERRORS.TEXT_TOO_MANY');
    });
  });
});
