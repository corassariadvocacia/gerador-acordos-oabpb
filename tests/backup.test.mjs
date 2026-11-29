import test from 'node:test';
import assert from 'node:assert/strict';
import { deveRemover, nomeDoBackup } from '../src/server/backupRegra.js';

test('nome do backup segue o padrao com data', () => {
  assert.equal(nomeDoBackup('2026-09-16'), 'Backup Acordos 2026-09-16');
});

test('remove apenas copias fora da retencao', () => {
  const agora = new Date('2026-09-16T12:00:00Z');
  assert.equal(deveRemover('Backup Acordos 2026-09-15', agora, 30), false);
  assert.equal(deveRemover('Backup Acordos 2026-07-01', agora, 30), true);
});

test('nao remove arquivo com nome fora do padrao', () => {
  const agora = new Date('2026-09-16T12:00:00Z');
  assert.equal(deveRemover('copia manual', agora, 30), false);
});
