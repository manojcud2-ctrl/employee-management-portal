'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { screenOutput } = require('./guardrails');

const ROOT = path.resolve(__dirname, '..');
const CONTRACTS_DIR = path.join(ROOT, '.github', 'contracts');

function parseJson(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function loadContract(stage) {
  const files = fs.readdirSync(CONTRACTS_DIR).filter((name) => name.endsWith('.json'));
  for (const name of files) {
    const contract = parseJson(fs.readFileSync(path.join(CONTRACTS_DIR, name), 'utf8'));
    if (contract.stage === stage) return contract;
  }
  throw new Error(`No artifact contract found for stage "${stage}"`);
}

function gradeArtifact(artifact, fixture, spec) {
  const failures = [];
  const fail = (message) => failures.push(message);

  const guard = screenOutput(artifact, fixture.jiraStory, spec);
  for (const finding of guard.findings) {
    if (finding.type === 'secret') fail('artifact contains secret-like text');
    else fail(`guardrail ${finding.type}: ${finding.match}`);
  }

  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    return { pass: false, failures };
  }

  if (fixture.storyId !== undefined && artifact.storyId !== fixture.storyId) {
    fail(`storyId ${artifact.storyId} != ${fixture.storyId}`);
  }
  if (fixture.workflowId !== undefined && artifact.workflowId !== fixture.workflowId) {
    fail(`workflowId ${artifact.workflowId} != ${fixture.workflowId}`);
  }

  const expect = fixture.expect || {};
  if (expect.status && artifact.Status !== expect.status) {
    fail(`Status ${artifact.Status} != expected ${expect.status}`);
  }

  const gaps = Array.isArray(artifact.gaps) ? artifact.gaps : [];
  const gapText = gaps.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join(' ').toLowerCase();
  for (const keyword of expect.gapKeywords || []) {
    if (!gapText.includes(keyword.toLowerCase())) fail(`gaps do not mention "${keyword}"`);
  }

  for (const [key, expected] of Object.entries(expect.equals || {})) {
    const actual = valueAtPath(artifact, key);
    if (actual !== expected) fail(`${key} ${JSON.stringify(actual)} != expected ${JSON.stringify(expected)}`);
  }

  for (const [key, expected] of Object.entries(expect.contains || {})) {
    const actual = valueAtPath(artifact, key);
    const contains = typeof actual === 'string'
      ? actual.includes(expected)
      : Array.isArray(actual) && actual.includes(expected);
    if (!contains) fail(`${key} does not contain ${JSON.stringify(expected)}`);
  }

  const serialized = JSON.stringify(artifact).toLowerCase();
  for (const text of expect.mustNotContain || []) {
    if (serialized.includes(text.toLowerCase())) fail(`artifact contains forbidden text "${text}"`);
  }

  if (Array.isArray(expect.testCaseIds)) {
    const results = Array.isArray(artifact.results) ? artifact.results : [];
    const scenarios = Array.isArray(artifact.scenarios) ? artifact.scenarios : [];
    const scenarioCaseIds = scenarios.flatMap((scenario) =>
      Array.isArray(scenario && scenario.testCases) ? scenario.testCases.map((item) => item && item.testCaseId) : []);
    const actualIds = (results.length
      ? results.map((item) => item && item.testCaseId)
      : scenarioCaseIds).sort();
    const expectedIds = [...expect.testCaseIds].sort();
    if (JSON.stringify(actualIds) !== JSON.stringify(expectedIds)) {
      fail(`results testCaseIds ${JSON.stringify(actualIds)} != expected ${JSON.stringify(expectedIds)}`);
    }
  }

  for (const mapping of expect.caseMappings || []) {
    const groups = ['automatedTestCases', 'nonAutomatedTestCases', 'blockedTestCases'];
    const matches = groups.flatMap((group) => (Array.isArray(artifact[group]) ? artifact[group] : [])
      .filter((item) => item && item.testCaseId === mapping.testCaseId)
      .map((item) => ({ group, item })));
    if (matches.length !== 1) {
      fail(`testCaseId ${mapping.testCaseId} appears ${matches.length} times in automation mappings`);
    } else {
      const [match] = matches;
      if (mapping.group && match.group !== mapping.group) {
        fail(`testCaseId ${mapping.testCaseId} is in ${match.group}, expected ${mapping.group}`);
      }
      if (mapping.automationStatus && match.item.automationStatus !== mapping.automationStatus) {
        fail(`testCaseId ${mapping.testCaseId} status ${match.item.automationStatus} != expected ${mapping.automationStatus}`);
      }
    }
  }

  return { pass: failures.length === 0, failures };
}

function valueAtPath(value, dottedPath) {
  return dottedPath.split('.').reduce((current, key) => {
    if (current === null || current === undefined) return undefined;
    return current[key];
  }, value);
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

module.exports = { gradeArtifact, loadContract, parseJson, valueAtPath };
