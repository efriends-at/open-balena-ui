import assert from 'node:assert/strict';
import test from 'node:test';
import { olderOptions } from './routes/deviceUpdates';

test('older supervisor options are the versions below the current one, newest first', () => {
  const records = [
    { id: '20.1.2', version: '20.1.2' },
    { id: '18.2.2', version: '18.2.2' },
    { id: 7, version: '18.2.2' },
    { id: '21.0.0', version: '21.0.0' },
    { id: '17.0.1', version: '17.0.1' },
  ];
  assert.deepEqual(
    olderOptions(records, '20.1.2').map((option) => option.version),
    ['18.2.2', '17.0.1'],
  );
});
