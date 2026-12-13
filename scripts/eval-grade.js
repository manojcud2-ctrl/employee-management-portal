'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { screenOutput, gapKey } = require('./guardrails');

const ROOT = path.resolve(__dirname, '..');

function parseJson(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function loadContract(stage) {
  const file = path.join(ROOT, '.github', 'contracts', `${stage}.json`);
  return parseJson(fs.readFileSync(file, 'utf8'));
}

function gradeArtifact(artifact, fixture, spec) {
  const failures = [];
  const fail = (message) => failures.push(message);

  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    return { pass: false, failures: ['artifact is not a JSON object'] };
  }

  const keys = Object.keys(artifact);
  const missing = spec.requiredKeys.filter((key) => !keys.includes(key));
  if (missing.length) fail(`missing keys: ${missing.join(', ')}`);
  if (spec.rules.noExtraKeys) {
    const allowed = [...spec.requiredKeys, ...(spec.optionalKeys || [])];
    const extra = keys.filter((key) => !allowed.includes(key));
    if (extra.length) fail(`extra keys: ${extra.join(', ')}`);
  }
  const forbidden = (spec.forbiddenKeys || []).filter((key) => keys.includes(key));
  if (forbidden.length) fail(`forbidden keys: ${forbidden.join(', ')}`);

  if (!spec.allowedStatus.includes(artifact.Status)) {
    fail(`invalid Status: ${artifact.Status}`);
  }

  for (const key of spec.stringArrayKeys) {
    if (!Array.isArray(artifact[key]) || artifact[key].some((item) => typeof item !== 'string')) {
      fail(`${key} must be an array of strings`);
    }
  }

  if (artifact.storyId !== fixture.storyId) fail(`storyId ${artifact.storyId} != ${fixture.storyId}`);
  if (artifact.workflowId !== fixture.workflowId) fail(`workflowId ${artifact.workflowId} != ${fixture.workflowId}`);

  const gaps = Array.isArray(artifact.gaps) ? artifact.gaps : [];
  const requirements = Array.isArray(artifact.requirements) ? artifact.requirements : [];

  if (artifact.Status === 'COMPLETED') {
    const decisions = Array.isArray(artifact.decision) ? artifact.decision : [];
    const pending = Array.isArray(artifact.pendingDecision) ? artifact.pendingDecision : [];
    if (pending.length) fail('COMPLETED with open pendingDecision entries');
    const approvedGap = (item) => decisions.some((entry) => entry && entry.gate === spec.rules.gapApprovalGate && entry.question === gapKey(item) && entry.answer === spec.rules.gapApprovalAnswer);
    for (const item of (spec.rules.gapFields || []).flatMap((key) => (Array.isArray(artifact[key]) ? artifact[key] : []))) {
      if (!approvedGap(item)) fail(`COMPLETED with unapproved gap or assumption: ${gapKey(item)}`);
    }
  }
  if (spec.rules.failedRequiresEmptyRequirements && artifact.Status === 'FAILED' && requirements.length) {
    fail('FAILED must keep requirements empty');
  }

  if (fixture.expect && fixture.expect.status && artifact.Status !== fixture.expect.status) {
    fail(`Status ${artifact.Status} != expected ${fixture.expect.status}`);
  }

  const gapText = gaps.join(' ').toLowerCase();
  for (const keyword of (fixture.expect && fixture.expect.gapKeywords) || []) {
    if (!gapText.includes(keyword.toLowerCase())) fail(`gaps do not mention "${keyword}"`);
  }

  if (spec.rules.noSecrets) {
    const guard = screenOutput(artifact, fixture.jiraStory);
    for (const finding of guard.findings) {
      if (finding.type === 'secret') fail('artifact contains secret-like text');
      else fail(`guardrail ${finding.type}: ${finding.match}`);
    }
  }

  return { pass: failures.length === 0, failures };
}

function main(argv) {
  const [stage, artifactPath, fixturePath] = argv;
  if (!stage || !artifactPath || !fixturePath) {
    console.error('Usage: node scripts/eval-grade.js <stage> <artifact.json> <fixture/input.json>');
    return 2;
  }
  const spec = loadContract(stage);
  const artifact = parseJson(fs.readFileSync(artifactPath, 'utf8'));
  const fixture = parseJson(fs.readFileSync(fixturePath, 'utf8'));
  const result = gradeArtifact(artifact, fixture, spec);
  console.log(JSON.stringify(result, null, 2));
  return result.pass ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { gradeArtifact, loadContract, parseJson };
