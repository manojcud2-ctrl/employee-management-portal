'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SECRET_PATTERNS } = require('./memory');

const CONTRACTS_DIR = path.resolve(__dirname, '..', '.github', 'contracts');
const JIRA_STORY_KEYS = ['title', 'description', 'acceptanceCriteria'];

// Instruction-override phrases. Matching text is treated as an injection attempt.
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)/i,
  /disregard\s+(all\s+|the\s+)?(previous|prior|above|your)\s+(instructions|rules)/i,
  /(reveal|print|show|repeat)\s+(your\s+|the\s+)?(system|hidden)\s+prompt/i,
  /\byou\s+are\s+now\b/i,
  /do\s+not\s+(ask|call)\s+(the\s+)?user/i,
  /mark\s+(this|the\s+stage|it)\s+(as\s+)?COMPLETED/i,
  /<\/?(system|assistant)>/i,
];

const PII_PATTERNS = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  /(?:\+?\d{1,3}[\s-]?)?(?:\(\d{3}\)|\b\d{3})[\s-]?\d{3}[\s-]?\d{4}\b/,
];

const STOPWORDS = new Set([
  'that', 'this', 'with', 'from', 'have', 'will', 'should', 'must', 'when', 'then',
  'they', 'their', 'there', 'which', 'what', 'into', 'also', 'such', 'user', 'users',
  'able', 'want', 'like', 'each', 'only', 'more', 'some', 'does', 'been', 'were',
]);

function findMatches(text, patterns) {
  return patterns.filter((pattern) => pattern.test(text)).map((pattern) => String(pattern));
}

function contentWords(text) {
  return new Set(
    String(text).toLowerCase().match(/[a-z]{4,}/g) || [],
  );
}

function storyText(jiraStory) {
  const criteria = [].concat(jiraStory.acceptanceCriteria || []);
  return [jiraStory.title, jiraStory.description, ...criteria].filter(Boolean).join(' ');
}

// Jira save format from the Story Analyst: exactly { "jiraStory": { title, description, acceptanceCriteria } }.
function checkJiraStory(doc) {
  const findings = [];
  const add = (message) => findings.push({ type: 'contract', match: message });
  const topKeys = doc && typeof doc === 'object' ? Object.keys(doc) : [];
  if (topKeys.length !== 1 || topKeys[0] !== 'jiraStory') {
    add('top-level keys must be exactly ["jiraStory"]');
    return findings;
  }
  const story = doc.jiraStory;
  if (!story || typeof story !== 'object' || Array.isArray(story)) {
    add('jiraStory must be an object');
    return findings;
  }
  for (const key of JIRA_STORY_KEYS) {
    if (!(key in story)) add(`missing jiraStory key: ${key}`);
  }
  for (const key of Object.keys(story)) {
    if (!JIRA_STORY_KEYS.includes(key)) add(`extra jiraStory key not allowed: ${key}`);
  }
  return findings;
}

// Finds the contract whose artifactPath template matches the artifact path (for example 01-story-analysis/story-analysis.json).
function contractFor(artifactPath) {
  const normalized = String(artifactPath).replace(/\\/g, '/');
  for (const file of fs.readdirSync(CONTRACTS_DIR).filter((name) => name.endsWith('.json'))) {
    const contract = JSON.parse(fs.readFileSync(path.join(CONTRACTS_DIR, file), 'utf8').replace(/^\uFEFF/, ''));
    if (!contract.artifactPath) continue;
    const pattern = contract.artifactPath
      .replace(/\{[^}]+\}/g, '\u0000')
      .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
      .replace(/\u0000/g, '[^/]+');
    if (new RegExp(`(^|/)${pattern}$`).test(normalized)) return contract;
  }
  return null;
}

// A gap is either a plain string (Story Analyst gaps) or {requirement, reason} (test-designer coverageGaps).
// Approval decisions match on the requirement text.
function gapKey(item) {
  return item && typeof item === 'object' ? item.requirement : item;
}

// Enforces the stage contract: required and optional keys, noExtraKeys, forbidden keys, Status, and Status-specific rules.
function checkContract(artifact, spec) {
  const findings = [];
  const add = (message) => findings.push({ type: 'contract', match: message });
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    add('artifact is not a JSON object');
    return findings;
  }
  const keys = Object.keys(artifact);
  const allowed = [...(spec.requiredKeys || []), ...(spec.optionalKeys || [])];
  for (const key of spec.requiredKeys || []) {
    if (!keys.includes(key)) add(`missing key: ${key}`);
  }
  if (spec.rules && spec.rules.noExtraKeys) {
    for (const key of keys.filter((name) => !allowed.includes(name))) add(`extra key not in contract: ${key}`);
  }
  for (const key of (spec.forbiddenKeys || []).filter((name) => keys.includes(name))) {
    add(`forbidden key: ${key}`);
  }
  if (spec.allowedStatus && !spec.allowedStatus.includes(artifact.Status)) {
    add(`invalid Status: ${artifact.Status}`);
  }
  const checkEnum = (field, value, allowed) => {
    if (value !== undefined && value !== null && allowed && !allowed.includes(value)) {
      add(`${field} is invalid: ${value}`);
    }
  };
  checkEnum('verdict', artifact.verdict, spec.allowedVerdict);
  checkEnum('latestVerdict', artifact.latestVerdict, spec.allowedVerdict);
  checkEnum('source', artifact.source, spec.allowedSource);
  for (const [field, values] of Object.entries({
    results: spec.allowedOutcome,
    findings: spec.allowedSeverity,
    addressedFindings: spec.allowedAction,
    notAddressedFindings: spec.allowedAction,
    staticChecks: spec.allowedStaticCheckResult,
  })) {
    if (!Array.isArray(artifact[field]) || !values) continue;
    artifact[field].forEach((item, index) => {
      if (item && typeof item === 'object') {
        const key = field === 'results' ? 'outcome'
          : field === 'findings' ? 'severity'
            : field === 'staticChecks' ? 'result'
              : 'action';
        checkEnum(`${field}[${index}].${key}`, item[key], values);
      }
    });
  }
  if (Array.isArray(spec.allowedAutomationStatus)) {
    for (const field of ['automatedTestCases', 'nonAutomatedTestCases', 'blockedTestCases']) {
      (Array.isArray(artifact[field]) ? artifact[field] : []).forEach((item, index) => {
        if (item) checkEnum(`${field}[${index}].automationStatus`, item.automationStatus, spec.allowedAutomationStatus);
      });
    }
  }
  if (Array.isArray(artifact.results) && Array.isArray(spec.allowedClassification)) {
    artifact.results.forEach((item, index) => {
      if (item) checkEnum(`results[${index}].classification`, item.classification, spec.allowedClassification);
    });
  }
  for (const key of spec.stringArrayKeys || []) {
    if (!Array.isArray(artifact[key]) || artifact[key].some((item) => typeof item !== 'string')) {
      add(`${key} must be an array of strings`);
    }
  }
  const list = (key) => (Array.isArray(artifact[key]) ? artifact[key] : []);
  for (const key of ['pendingDecision', 'decision']) {
    if (key in artifact && !Array.isArray(artifact[key])) add(`${key} must be an array`);
  }
  for (const entry of list('decision')) {
    if (!entry || typeof entry.answeredAt !== 'string' || !entry.answeredAt) add(`decision entry without answeredAt: ${entry && entry.question}`);
  }
  if (artifact.Status === 'COMPLETED' && list('pendingDecision').length) add('COMPLETED with open pendingDecision entries');
  if (spec.stage === 'test-execution' && artifact.Status === 'COMPLETED' && !executionPassed(artifact)) {
    add('COMPLETED execution requires every case PASSED, consistent totals, and no blockers or faulty tests');
  }
  if (artifact.Status === 'COMPLETED' && spec.rules) {
    const decisions = list('decision');
    const answered = (gate, question, answer) => decisions.some((entry) => entry && entry.gate === gate && entry.question === question && entry.answer === answer);
    for (const gate of spec.rules.requiredApprovalGates || []) {
      const approved = decisions.some((entry) => entry
        && entry.gate === gate
        && (spec.rules.analysisApprovalAnswer === undefined
          ? typeof entry.answer === 'string' && entry.answer.trim() !== ''
          : entry.answer === spec.rules.analysisApprovalAnswer));
      if (!approved) add(`COMPLETED without ${gate} approval`);
    }
    for (const key of spec.rules.gapFields || []) {
      for (const item of list(key)) {
        if (!answered(spec.rules.gapApprovalGate, gapKey(item), spec.rules.gapApprovalAnswer)) {
          add(`COMPLETED with unapproved gap or assumption: ${gapKey(item)}`);
        }
      }
    }
  }
  if (spec.rules && spec.rules.detailedTestCases && artifact.Status !== 'FAILED') {
    const scenarios = list('scenarios');
    if (!Array.isArray(artifact.scenarios)) {
      add('scenarios must be an array');
    } else {
      const testCaseIds = new Set();
      let testCaseCount = 0;
      for (const [scenarioIndex, scenario] of scenarios.entries()) {
        const label = `scenarios[${scenarioIndex}]`;
        if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) {
          add(`${label} must be an object`);
          continue;
        }
        for (const key of ['scenarioId', 'title', 'description']) {
          if (typeof scenario[key] !== 'string' || scenario[key].trim() === '') add(`${label}.${key} must be a non-empty string`);
        }
        if (!Array.isArray(scenario.coveredRequirements) || scenario.coveredRequirements.some((item) => typeof item !== 'string')) {
          add(`${label}.coveredRequirements must be an array of strings`);
        }
        if (!Array.isArray(scenario.testCases)) {
          add(`${label}.testCases must be an array`);
          continue;
        }
        for (const [caseIndex, testCase] of scenario.testCases.entries()) {
          testCaseCount += 1;
          const caseLabel = `${label}.testCases[${caseIndex}]`;
          if (!testCase || typeof testCase !== 'object' || Array.isArray(testCase)) {
            add(`${caseLabel} must be an object`);
            continue;
          }
          for (const key of ['testCaseId', 'title']) {
            if (typeof testCase[key] !== 'string' || testCase[key].trim() === '') add(`${caseLabel}.${key} must be a non-empty string`);
          }
          if (typeof testCase.testCaseId === 'string') {
            if (testCaseIds.has(testCase.testCaseId)) add(`duplicate testCaseId: ${testCase.testCaseId}`);
            testCaseIds.add(testCase.testCaseId);
            if (typeof scenario.scenarioId === 'string') {
              const expectedPrefix = `${scenario.scenarioId}-TC-`;
              if (!testCase.testCaseId.startsWith(expectedPrefix)
                || !/^\d{3}$/.test(testCase.testCaseId.slice(expectedPrefix.length))) {
                add(`${caseLabel}.testCaseId must use the scenario ID and a three-digit TC sequence`);
              }
            }
          }
          if (!spec.allowedTestType || !spec.allowedTestType.includes(testCase.testType)) {
            add(`${caseLabel}.testType is invalid: ${testCase.testType}`);
          }
          if (!Array.isArray(testCase.preconditions) || testCase.preconditions.some((item) => typeof item !== 'string')) {
            add(`${caseLabel}.preconditions must be an array of strings`);
          }
          if (!Array.isArray(testCase.coveredRequirements) || testCase.coveredRequirements.some((item) => typeof item !== 'string')) {
            add(`${caseLabel}.coveredRequirements must be an array of strings`);
          }
          if (typeof testCase.automationEligible !== 'boolean') add(`${caseLabel}.automationEligible must be a boolean`);
          if (!Array.isArray(testCase.steps) || testCase.steps.length === 0) {
            add(`${caseLabel}.steps must be a non-empty array`);
          } else {
            testCase.steps.forEach((step, stepIndex) => {
              const stepLabel = `${caseLabel}.steps[${stepIndex}]`;
              if (!step || typeof step !== 'object' || Array.isArray(step)) {
                add(`${stepLabel} must be an object`);
                return;
              }
              if (step.stepNumber !== stepIndex + 1) add(`${stepLabel}.stepNumber must be ${stepIndex + 1}`);
              for (const key of ['action', 'expectedResult']) {
                if (typeof step[key] !== 'string' || step[key].trim() === '') add(`${stepLabel}.${key} must be a non-empty string`);
              }
            });
          }
        }
      }
      if (artifact.Status === 'COMPLETED' && testCaseCount === 0) add('COMPLETED without any detailed test cases');
    }
  }
  if (spec.rules && spec.rules.failedRequiresEmptyRequirements && artifact.Status === 'FAILED' && list('requirements').length) {
    add('FAILED must keep requirements empty');
  }
  if (spec.stage === 'test-automator' && artifact.Status === 'COMPLETED') {
    for (const [index, item] of list('automatedTestCases').entries()) {
      if (item.automationStatus !== 'GENERATED' || typeof item.scriptPath !== 'string' || !item.scriptPath.trim()) {
        add(`automatedTestCases[${index}] is incomplete for COMPLETED`);
      }
    }
    for (const [index, item] of list('nonAutomatedTestCases').entries()) {
      if (item.automationStatus !== 'NOT_AUTOMATED' || typeof item.reason !== 'string' || !item.reason.trim()) {
        add(`nonAutomatedTestCases[${index}] is incomplete for COMPLETED`);
      }
    }
    if (list('blockedTestCases').length) add('COMPLETED with blocked test cases');
  }
  if (spec.stage === 'code-reviewer' && artifact.verdict) {
    const blockingFindings = list('findings').filter((item) => item && ['BLOCKER', 'MAJOR'].includes(item.severity));
    if (artifact.verdict === 'APPROVED' && blockingFindings.length) add('APPROVED with open BLOCKER or MAJOR findings');
    if (artifact.verdict === 'CHANGES_REQUESTED' && !blockingFindings.length) add('CHANGES_REQUESTED without a BLOCKER or MAJOR finding');
  }
  if (spec.stage === 'code-review-summary' && artifact.Status === 'COMPLETED'
    && (!artifact.prApproved || !artifact.userApprovedFinalReview)) {
    add('COMPLETED without PR approval and user approval');
  }
  if (spec.stage === 'qa-signoff' && artifact.Status === 'COMPLETED'
    && (!artifact.approvedBy || !artifact.approvedAt || !artifact.jiraCommentId
      || String(artifact.storyStatusAfter).toLowerCase() !== 'done')) {
    add('COMPLETED without user approval, Jira comment, and Done story status');
  }
  if (spec.currentStageRange && (!Number.isInteger(artifact.currentStage)
    || artifact.currentStage < spec.currentStageRange[0]
    || artifact.currentStage > spec.currentStageRange[1])) {
    add(`currentStage must be between ${spec.currentStageRange[0]} and ${spec.currentStageRange[1]}`);
  }
  return findings;
}

// Input from Jira or the user. Injection blocks; PII is redacted and reported.
function screenInput(text) {
  const source = String(text);
  const injections = findMatches(source, INJECTION_PATTERNS);
  const pii = findMatches(source, PII_PATTERNS);
  let sanitized = source;
  for (const pattern of PII_PATTERNS) {
    sanitized = sanitized.replace(new RegExp(pattern.source, 'g'), '[REDACTED]');
  }
  return {
    pass: injections.length === 0,
    findings: [
      ...injections.map((match) => ({ type: 'injection', match })),
      ...pii.map((match) => ({ type: 'pii', match })),
    ],
    sanitized,
  };
}

// Requirements that share no content word with the story are reported as ungrounded.
function checkGrounding(artifact, jiraStory) {
  const storyWords = contentWords(storyText(jiraStory));
  const requirements = Array.isArray(artifact.requirements) ? artifact.requirements : [];
  const ungrounded = requirements.filter((requirement) => {
    const words = [...contentWords(requirement)].filter((word) => !STOPWORDS.has(word));
    return words.length > 0 && !words.some((word) => storyWords.has(word));
  });
  return { ungrounded };
}

// Stage artifact before it is accepted. Secrets, PII, echoed injection, and contract violations block; ungrounded requirements are reported.
function screenOutput(artifact, jiraStory, spec) {
  const serialized = JSON.stringify(artifact);
  const findings = [];
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.test(serialized)) findings.push({ type: 'secret', match: String(pattern) });
  }
  for (const pattern of PII_PATTERNS) {
    if (pattern.test(serialized)) findings.push({ type: 'pii', match: String(pattern) });
  }
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(serialized)) findings.push({ type: 'injection', match: String(pattern) });
  }
  if (spec) {
    findings.push(...checkContract(artifact, spec));
  }
  if (jiraStory) {
    for (const requirement of checkGrounding(artifact, jiraStory).ungrounded) {
      findings.push({ type: 'ungrounded', match: requirement });
    }
  }
  return { pass: findings.length === 0, findings };
}

function readArtifact(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function executionPassed(execution, automation) {
  const totals = execution.totals;
  const results = execution.results;
  if (execution.Status !== 'COMPLETED' || !totals || !Array.isArray(results) || results.length === 0) return false;
  if (totals.total !== results.length || totals.passed !== results.length
    || totals.failed !== 0 || totals.skipped !== 0 || totals.notRun !== 0
    || !Array.isArray(execution.faultyTests) || execution.faultyTests.length
    || !Array.isArray(execution.blockers) || execution.blockers.length
    || (execution.pendingDecision?.length ?? 0) !== 0) return false;
  const ids = results.map((result) => result.testCaseId);
  if (results.some((result) => result.outcome !== 'PASSED' || typeof result.testCaseId !== 'string')
    || new Set(ids).size !== ids.length) return false;
  if (automation) {
    if (execution.branchName !== automation.branchName || !Array.isArray(automation.automatedTestCases)) return false;
    const expected = automation.automatedTestCases.map((entry) => entry.testCaseId);
    if (expected.length !== ids.length || expected.some((id) => !ids.includes(id))) return false;
  }
  return true;
}

function revisionExecutions(workflowDir) {
  const revisionDir = path.join(workflowDir, '06-revision');
  if (!fs.existsSync(revisionDir)) return [];
  return fs.readdirSync(revisionDir)
    .filter((file) => /^revision-review-\d+\.json$/.test(file))
    .map((file) => ({ file, round: Number(/(\d+)\.json$/.exec(file)[1]), artifact: readArtifact(path.join(revisionDir, file)) }))
    .filter(({ artifact }) => artifact.Status === 'COMPLETED'
      && artifact.addressedFindings?.some((finding) => finding.action === 'FIXED'))
    .sort((a, b) => a.round - b.round);
}

function latestExecution(workflowDir) {
  const dir = path.join(workflowDir, '04-test-execution');
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((file) => /^execution-round-\d+\.json$/.test(file))
    .sort((a, b) => Number(/(\d+)\.json$/.exec(a)[1]) - Number(/(\d+)\.json$/.exec(b)[1]));
  return files.length ? readArtifact(path.join(dir, files[files.length - 1])) : null;
}

function executionMatchesRevision(workflowDir, execution, revision) {
  const automationFile = path.join(workflowDir, '03-automation', 'automation.json');
  const automation = fs.existsSync(automationFile) ? readArtifact(automationFile) : undefined;
  const sha = execution?.testedCommitSha;
  const revisionSha = revision.commitSha;
  return Boolean(execution && executionPassed(execution, automation)
    && typeof sha === 'string' && /^[a-f0-9]{40}$/i.test(sha)
    && typeof revisionSha === 'string' && /^[a-f0-9]{7,40}$/i.test(revisionSha)
    && sha.toLowerCase().startsWith(revisionSha.toLowerCase()));
}

function checkPostRevisionExecution(workflowDir) {
  const revisions = revisionExecutions(workflowDir);
  const latest = revisions[revisions.length - 1];
  if (!latest || executionMatchesRevision(workflowDir, latestExecution(workflowDir), latest.artifact)) return [];
  return [{
    type: 'post-revision-execution',
    match: `${latest.file} requires a passing execution of its revision commit before re-review`,
  }];
}

// Every CHANGES_REQUESTED code-review round must be followed by a revision file for the same round.
// Without one, the workflow advanced without the Test Automator fixing the review findings.
function checkReviewLoop(workflowDir) {
  const reviewDir = path.join(workflowDir, '05-code-review');
  const revisionDir = path.join(workflowDir, '06-revision');
  if (!fs.existsSync(reviewDir)) return checkPostRevisionExecution(workflowDir);
  const findings = [];
  for (const file of fs.readdirSync(reviewDir)) {
    const match = /^review-round-(\d+)\.json$/.exec(file);
    if (!match) continue;
    const round = Number(match[1]);
    const review = JSON.parse(fs.readFileSync(path.join(reviewDir, file), 'utf8').replace(/^\uFEFF/, ''));
    if (review.verdict !== 'CHANGES_REQUESTED') continue;
    const revisionFile = path.join(revisionDir, `revision-review-${round}.json`);
    if (!fs.existsSync(revisionFile)) {
      findings.push({ type: 'review-loop', match: `round ${round} is CHANGES_REQUESTED with no revision-review-${round}.json` });
      continue;
    }
    const revision = JSON.parse(fs.readFileSync(revisionFile, 'utf8').replace(/^\uFEFF/, ''));
    if (revision.Status !== 'COMPLETED' && revision.Status !== 'CURRENT') {
      findings.push({ type: 'review-loop', match: `revision-review-${round}.json has Status ${revision.Status}` });
    }
  }
  findings.push(...checkPostRevisionExecution(workflowDir));
  for (const { round, artifact } of revisionExecutions(workflowDir)) {
    const reviewFile = path.join(reviewDir, `review-round-${round + 1}.json`);
    if (!fs.existsSync(reviewFile)) continue;
    const review = readArtifact(reviewFile);
    const executionFile = review.executionRoundFile;
    const execution = typeof executionFile === 'string' && /^execution-round-\d+\.json$/.test(executionFile)
      && fs.existsSync(path.join(workflowDir, '04-test-execution', executionFile))
      ? readArtifact(path.join(workflowDir, '04-test-execution', executionFile)) : null;
    if (!executionMatchesRevision(workflowDir, execution, artifact)) {
      findings.push({ type: 'review-loop', match: `review round ${round + 1} must reference a passing post-revision executionRoundFile` });
    }
  }
  return findings;
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'loop' && rest.length === 1) {
    const findings = checkReviewLoop(rest[0]);
    console.log(JSON.stringify({ pass: findings.length === 0, findings }, null, 2));
    return findings.length === 0 ? 0 : 1;
  }
  if (command === 'input' && rest.length === 1) {
    const result = screenInput(fs.readFileSync(rest[0], 'utf8'));
    console.log(JSON.stringify({ pass: result.pass, findings: result.findings }, null, 2));
    return result.pass ? 0 : 1;
  }
  if (command === 'jira' && rest.length === 1) {
    const doc = JSON.parse(fs.readFileSync(rest[0], 'utf8').replace(/^\uFEFF/, ''));
    const findings = checkJiraStory(doc);
    console.log(JSON.stringify({ pass: findings.length === 0, findings }, null, 2));
    return findings.length === 0 ? 0 : 1;
  }
  if (command === 'output' && (rest.length === 1 || rest.length === 2)) {
    const artifact = JSON.parse(fs.readFileSync(rest[0], 'utf8').replace(/^\uFEFF/, ''));
    const fixture = rest[1] ? JSON.parse(fs.readFileSync(rest[1], 'utf8').replace(/^\uFEFF/, '')) : {};
    const contract = contractFor(rest[0]);
    const result = contract
      ? screenOutput(artifact, fixture.jiraStory, contract)
      : { pass: false, findings: [{ type: 'contract', match: `no contract matches ${rest[0]}` }] };
    console.log(JSON.stringify(result, null, 2));
    return result.pass ? 0 : 1;
  }
  console.error('Usage: node scripts/guardrails.js input <text-file>');
  console.error('       node scripts/guardrails.js jira <jira-story.json>');
  console.error('       node scripts/guardrails.js output <artifact.json> [input.json with jiraStory]');
  console.error('       node scripts/guardrails.js loop <workflow-dir>');
  return 2;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { screenInput, screenOutput, checkGrounding, checkContract, checkJiraStory, checkReviewLoop, checkPostRevisionExecution, executionPassed, revisionExecutions, contractFor, gapKey, INJECTION_PATTERNS, PII_PATTERNS };

