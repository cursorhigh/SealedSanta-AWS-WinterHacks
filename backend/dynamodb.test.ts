import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConditionalCheckFailedError } from './errors';
import { mapDynamoTransactionError } from './repository/dynamodb';

function namedError(name: string, cancellationReasons?: Array<{ Code?: string }>): Error {
  const error = new Error(name);
  error.name = name;
  if (cancellationReasons !== undefined) {
    Object.assign(error, { CancellationReasons: cancellationReasons });
  }
  return error;
}

test('maps only conditional or conflict transaction cancellations to conflicts', () => {
  const conditional = mapDynamoTransactionError(
    namedError('TransactionCanceledException', [
      { Code: 'None' },
      { Code: 'ConditionalCheckFailed' },
    ]),
  );
  assert.ok(conditional instanceof ConditionalCheckFailedError);

  const conflict = mapDynamoTransactionError(
    namedError('TransactionCanceledException', [{ Code: 'TransactionConflict' }]),
  );
  assert.ok(conflict instanceof ConditionalCheckFailedError);

  const throttled = namedError('TransactionCanceledException', [{ Code: 'ThrottlingError' }]);
  assert.equal(mapDynamoTransactionError(throttled), throttled);

  const mixed = namedError('TransactionCanceledException', [
    { Code: 'ConditionalCheckFailed' },
    { Code: 'ValidationError' },
  ]);
  assert.equal(mapDynamoTransactionError(mixed), mixed);

  const noReasons = namedError('TransactionCanceledException');
  assert.equal(mapDynamoTransactionError(noReasons), noReasons);

  const failed = namedError('ConditionalCheckFailedException');
  assert.ok(mapDynamoTransactionError(failed) instanceof ConditionalCheckFailedError);

  const mappedUnknown = mapDynamoTransactionError({ code: 'not an error' });
  assert.ok(mappedUnknown instanceof Error);
  assert.equal(mappedUnknown.name, 'Error');
});
