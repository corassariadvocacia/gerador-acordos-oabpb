import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSAO } from '../src/lib/versao.js';

test('a versao do projeto esta declarada', () => {
  assert.match(VERSAO, /^\d+\.\d+\.\d+$/);
});
