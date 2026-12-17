import assert from 'node:assert/strict';
import test from 'node:test';
import { IPC_WHITELIST } from './ipcContracts';

test('desktop IPC does not expose a local database persistence channel', () => {
  const databaseChannels = Object.keys(IPC_WHITELIST).filter((channel) => channel.startsWith('db:'));
  assert.deepEqual(databaseChannels, []);
});
