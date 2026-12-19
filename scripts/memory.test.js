'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreEntry, searchMemory, SECRET_PATTERNS } = require('./memory');

test('searchMemory returns shared procedural facts only', () => {
  const results = searchMemory({ keywords: 'playwright', stage: 'Test Execution Agent' });
  assert.ok(results.every((entry) => entry.type === 'fact' && entry.status === 'active'));
});

test('secret patterns flag credentials and allow normal text', () => {
  const isSecret = (text) => SECRET_PATTERNS.some((pattern) => pattern.test(text));
  assert.equal(isSecret('Use token ghp_abcdefghijklmnopqrstuvwxyz123456 for GitHub'), true);
  assert.equal(isSecret('api_key = abc123'), true);
  assert.equal(isSecret('GitHub Enterprise posting was unauthorized for managed users'), false);
});

test('scoreEntry counts matching terms from fact text and keywords', () => {
  const entry = { fact: 'Playwright uses stable test IDs', keywords: ['Playwright', 'test'] };
  assert.equal(scoreEntry(entry, ['playwright', 'test']), 2);
  assert.equal(scoreEntry(entry, ['suite']), 0);
});
