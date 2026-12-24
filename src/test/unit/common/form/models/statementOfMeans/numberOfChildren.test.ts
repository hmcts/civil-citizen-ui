import {NumberOfChildren} from 'form/models/statementOfMeans/dependants/numberOfChildren';

describe('NumberOfChildren model', () => {
  describe('totalNumberOfChildren', () => {
    it('should return zero when no numbers are provided', () => {
      const numberOfChildren = new NumberOfChildren();

      expect(numberOfChildren.totalNumberOfChildren()).toBe(0);
    });

    it('should add all age groups when provided', () => {
      const numberOfChildren = new NumberOfChildren(1, 2, 3);

      expect(numberOfChildren.totalNumberOfChildren()).toBe(6);
    });
  });
});
