import {convertToEvidenceType} from 'models/evidence/evidenceType';

describe('Evidence type', () => {
  describe('convertToEvidenceType', () => {
    it('should return undefined when the evidence type is missing', () => {
      //When
      const result = convertToEvidenceType(undefined);
      //Then
      expect(result).toBeUndefined();
    });
  });
});
