import {GenericYesNo} from 'form/models/genericYesNo';
import {YesNo, YesNoUpperCamelCase} from 'form/models/yesNo';

export const toCCDYesNo = (value: YesNo | string | undefined) => {
  if (value) {
    return value === YesNo.YES ? YesNoUpperCamelCase.YES : YesNoUpperCamelCase.NO;
  }
};

export const toCCDYesNoReverse = (value: YesNo | string | undefined) => {
  if (value) {
    return value === YesNo.YES ? YesNoUpperCamelCase.NO : YesNoUpperCamelCase.YES;
  }
};

export const toCCDYesNoFromGenericYesNo = (value: GenericYesNo) => {
  if (value?.option) {
    return value?.option === YesNo.YES ? YesNoUpperCamelCase.YES : YesNoUpperCamelCase.NO;
  }
};

export const toCCDYesNoFromBoolean = (value: boolean | undefined) => {
  if (value !== undefined) {
    return value ? YesNoUpperCamelCase.YES : YesNoUpperCamelCase.NO;
  }
};

export const toCCDYesNoFromBooleanString = (value: string | undefined) => {
  if (value === 'true') {
    return YesNoUpperCamelCase.YES;
  } else if (value === 'false') {
    return YesNoUpperCamelCase.NO;
  }
};
