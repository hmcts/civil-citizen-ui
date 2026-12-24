import {RegularExpenses} from 'form/models/statementOfMeans/expensesAndIncome/regularExpenses';
import {Transaction} from 'form/models/statementOfMeans/expensesAndIncome/transaction';
import {OtherTransaction} from 'form/models/statementOfMeans/expensesAndIncome/otherTransaction';
import {TransactionSource} from 'form/models/statementOfMeans/expensesAndIncome/transactionSource';
import {TransactionSchedule} from 'form/models/statementOfMeans/expensesAndIncome/transactionSchedule';

describe('RegularExpenses', () => {
  test('should leave all expenses undefined when no params are provided', () => {
    // When
    const regularExpenses = new RegularExpenses();

    // Then
    expect(regularExpenses.mortgage).toBeUndefined();
    expect(regularExpenses.other).toBeUndefined();
  });

  describe('convertToScheduledAmount', () => {
    test('should convert transactions and other transactions to scheduled amounts', () => {
      // Given
      const regularExpenses = new RegularExpenses({
        mortgage: Transaction.buildPopulatedForm('mortgage', '100', TransactionSchedule.MONTH),
        other: new OtherTransaction(true, [new TransactionSource({name: 'gym', amount: 20, schedule: TransactionSchedule.WEEK})]),
      });

      // When
      const result = RegularExpenses.convertToScheduledAmount(regularExpenses);

      // Then
      expect(result).toEqual([
        {amount: 100, schedule: TransactionSchedule.MONTH},
        {amount: 20, schedule: TransactionSchedule.WEEK},
      ]);
    });

    test('should skip transactions without a transaction source and other transactions without sources', () => {
      // Given
      const regularExpenses = new RegularExpenses({
        mortgage: new Transaction(true),
        other: new OtherTransaction(true),
      });

      // When
      const result = RegularExpenses.convertToScheduledAmount(regularExpenses);

      // Then
      expect(result).toEqual([]);
    });
  });
});
