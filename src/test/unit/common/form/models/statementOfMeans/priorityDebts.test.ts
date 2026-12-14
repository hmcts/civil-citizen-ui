import {PriorityDebts} from 'form/models/statementOfMeans/priorityDebts';
import {Transaction} from 'form/models/statementOfMeans/expensesAndIncome/transaction';
import {TransactionSchedule} from 'form/models/statementOfMeans/expensesAndIncome/transactionSchedule';

describe('PriorityDebts model', () => {
  describe('convertToScheduledAmount', () => {
    it('should convert priority debts to scheduled amounts', () => {
      const priorityDebts = new PriorityDebts({
        rent: Transaction.buildPopulatedForm('rent', '500', TransactionSchedule.MONTH),
      });

      const result = PriorityDebts.convertToScheduledAmount(priorityDebts);

      expect(result).toEqual([{amount: 500, schedule: TransactionSchedule.MONTH}]);
    });

    it('should skip priority debts without a transaction source', () => {
      const priorityDebts = new PriorityDebts({
        rent: new Transaction(true),
      });

      const result = PriorityDebts.convertToScheduledAmount(priorityDebts);

      expect(result).toEqual([]);
    });
  });
});
