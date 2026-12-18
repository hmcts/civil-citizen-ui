import {CourtOrder} from 'form/models/statementOfMeans/courtOrders/courtOrder';

describe('CourtOrder model', () => {
  describe('fromObject', () => {
    it('should return an empty court order when value is missing', () => {
      const result = CourtOrder.fromObject();

      expect(result).toEqual(new CourtOrder(undefined, undefined, undefined));
    });
  });
});
