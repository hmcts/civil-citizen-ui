import {validateSync} from 'class-validator';
import {QualifyingQuestion} from 'form/models/queryManagement/queryManagement';

describe('queryManagement models', () => {
  describe('QualifyingQuestion', () => {
    it('should use an empty validation message when option and message name are missing', () => {
      const form = new QualifyingQuestion(undefined, []);

      const errors = validateSync(form);

      expect(errors[0].constraints?.isDefined).toBe('');
    });
  });
});
