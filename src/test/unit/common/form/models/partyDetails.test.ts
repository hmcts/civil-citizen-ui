import {ValidationError} from 'class-validator';
import {GenericForm} from 'form/models/genericForm';
import {generateCorrespondenceAddressErrorMessages, PartyDetails} from 'form/models/partyDetails';

describe('generateCorrespondenceAddressErrorMessages', () => {
  it('should append _CORRESPONDENCE to correspondence address child errors and leave other errors unchanged', () => {
    //Given
    const otherError: ValidationError = {property: 'firstName', constraints: {isDefined: 'ERRORS.ENTER_FIRST_NAME'}};
    const correspondenceError: ValidationError = {
      property: 'correspondenceAddress',
      children: [{property: 'addressLine1', constraints: {isNotEmpty: 'ERRORS.VALID_ADDRESS_LINE_1'}}],
    };
    const form = new GenericForm(new PartyDetails({}), [otherError, correspondenceError]);
    //When
    generateCorrespondenceAddressErrorMessages(form);
    //Then
    expect(form.errors?.[0]).toEqual(otherError);
    expect(form.errors?.[1].children?.[0].constraints).toEqual({error: 'ERRORS.VALID_ADDRESS_LINE_1_CORRESPONDENCE'});
  });

  it('should set errors to empty array when errors is undefined', () => {
    //Given
    const form = new GenericForm(new PartyDetails({}));
    //When
    generateCorrespondenceAddressErrorMessages(form);
    //Then
    expect(form.errors).toEqual([]);
  });

  it('should set children to empty array when correspondence address error has no children', () => {
    //Given
    const correspondenceError: ValidationError = {property: 'correspondenceAddress'};
    const form = new GenericForm(new PartyDetails({}), [correspondenceError]);
    //When
    generateCorrespondenceAddressErrorMessages(form);
    //Then
    expect(form.errors?.[0].children).toEqual([]);
  });

  it('should leave a correspondence address child error unchanged when it has no constraints', () => {
    //Given
    const child: ValidationError = {property: 'addressLine1'};
    const correspondenceError: ValidationError = {property: 'correspondenceAddress', children: [child]};
    const form = new GenericForm(new PartyDetails({}), [correspondenceError]);
    //When
    generateCorrespondenceAddressErrorMessages(form);
    //Then
    expect(form.errors?.[0].children?.[0]).toEqual(child);
  });
});

describe('partyDetails name validation', () => {
  const address = {addressLine1: 'Address line 1', city: 'London', postCode: 'SW1A 1AA'};

  it('should show the title error on title and the too many characters error on last name', async () => {
    //Given
    const partyDetails = new PartyDetails({title: 'T'.repeat(36), firstName: 'J'.repeat(20), lastName: 'B'.repeat(20), ...address});
    const form = new GenericForm(partyDetails);
    //When
    await form.validate();
    //Then
    expect(form.errorFor('title')).toEqual('ERRORS.ENTER_VALID_TITLE');
    expect(form.errorFor('lastName')).toEqual('ERRORS.TEXT_TOO_MANY');
  });

  it('should show the too many characters error on last name when a valid title is used', async () => {
    //Given
    const partyDetails = new PartyDetails({title: 'Mr', firstName: 'J'.repeat(40), lastName: 'B'.repeat(40), ...address});
    const form = new GenericForm(partyDetails);
    //When
    await form.validate();
    //Then
    expect(form.errorFor('title')).toEqual(' ');
    expect(form.errorFor('lastName')).toEqual('ERRORS.TEXT_TOO_MANY');
  });
});
