'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { summarize } = require('./eval-summary');

const spec = {
  requiredKeys: ['storyId', 'workflowId', 'Status', 'title', 'businessObjective', 'requirements', 'gaps', 'assumptions', 'summary'],
  allowedStatus: ['CURRENT', 'COMPLETED', 'FAILED'],
  stringArrayKeys: ['requirements', 'gaps', 'assumptions'],
  rules: { noExtraKeys: true, completedRequiresNoGapsOrAssumptions: true, failedRequiresEmptyRequirements: true, noSecrets: true },
  forbiddenKeys: [],
};

test('summarize grades saved artifacts and reports missing ones', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-summary-'));
  try {
    const fixtures = path.join(root, 'fixtures');
    const results = path.join(root, 'results');
    fs.mkdirSync(path.join(fixtures, 'sa-x'), { recursive: true });
    fs.writeFileSync(path.join(fixtures, 'sa-x', 'input.json'), JSON.stringify({
      workflowId: 'wf-1', storyId: 'EMP-1', expect: { status: 'CURRENT', gapKeywords: [] },
    }));
    const good = {
      storyId: 'EMP-1', workflowId: 'wf-1', Status: 'CURRENT', title: 't', businessObjective: 'b',
      requirements: ['r'], gaps: [], assumptions: [], summary: 's',
    };
    const caseDir = path.join(results, 'run1', 'model-a', 'sa-x');
    fs.mkdirSync(caseDir, { recursive: true });
    fs.writeFileSync(path.join(caseDir, 'story-analysis.json'), JSON.stringify(good));
    fs.mkdirSync(path.join(results, 'run1', 'model-b', 'sa-x'), { recursive: true });

    const rows = summarize(results, fixtures, spec);
    const byModel = Object.fromEntries(rows.map((row) => [row.model, row]));
    assert.strictEqual(byModel['model-a'].grade, 'PASS');
    assert.strictEqual(byModel['model-b'].grade, 'MISSING');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
