import {YesNo, YesNoUpperCamelCase} from 'form/models/yesNo';
import {GenericYesNo} from 'form/models/genericYesNo';

export const toCUIGenericYesNo = (value?: YesNoUpperCamelCase) : GenericYesNo | undefined => {
  if (value) {
    return value === YesNoUpperCamelCase.YES ? new GenericYesNo(YesNo.YES) : new GenericYesNo(YesNo.NO);
  }
  return undefined;
};

export const toCUIYesNo = (value?: YesNoUpperCamelCase) : YesNo | undefined => {
  if (value) {
    return value === YesNoUpperCamelCase.YES ? YesNo.YES : YesNo.NO;
  }
  return undefined;
};

export const toCUIBoolean = (value: YesNoUpperCamelCase) => {
  if (value) {
    return value === YesNoUpperCamelCase.YES;
  }
};

export const toCUIBooleanString = (value: YesNoUpperCamelCase) => {
  if (value) {
    return value === YesNoUpperCamelCase.YES ? 'true' : 'false';
  }
};
