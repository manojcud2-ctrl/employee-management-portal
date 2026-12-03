'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreEntry, SECRET_PATTERNS } = require('./memory');

test('secret patterns flag credentials and allow normal text', () => {
  const isSecret = (text) => SECRET_PATTERNS.some((pattern) => pattern.test(text));
  assert.equal(isSecret('Use token ghp_abcdefghijklmnopqrstuvwxyz123456 for GitHub'), true);
  assert.equal(isSecret('api_key = abc123'), true);
  assert.equal(isSecret('GitHub Enterprise posting was unauthorized for managed users'), false);
});

test('scoreEntry counts matching terms from fact text and keywords', () => {
  const entry = { fact: 'Qase suite is Functional UI', keywords: ['Qase', 'suite'] };
  assert.equal(scoreEntry(entry, ['qase', 'suite']), 2);
  assert.equal(scoreEntry(entry, ['playwright']), 0);
});
