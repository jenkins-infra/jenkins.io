import assert from 'node:assert/strict';
import { test } from 'node:test';
import asciidoctor from '@asciidoctor/core';
import { hideWarnings } from './asciidoctor-warnings.mjs';

test('only Asciidoctor warnings are suppressed and the logger can be restored', () => {
  const processor = asciidoctor();
  const { LoggerManager, MemoryLogger } = processor;
  const original = LoggerManager.getLogger();
  const logger = MemoryLogger.create();
  LoggerManager.setLogger(logger);
  const restore = hideWarnings(processor);
  try {
    processor.convert('[source,js]\n----\nunclosed');
    logger.info('info stays visible');
    logger.error('error stays visible');
    assert.deepEqual(logger.getMessages().map(({ severity }) => severity), ['INFO', 'ERROR']);
    restore();
    processor.convert('[source,js]\n----\nunclosed');
    assert.equal(logger.getMessages().at(-1).severity, 'WARN');
  } finally {
    restore();
    LoggerManager.setLogger(original);
  }
});
