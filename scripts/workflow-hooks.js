'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { contractFor, screenOutput, screenInput, checkJiraStory } = require('./guardrails');
const workflow = require('./workflow-state');

const AGENTS = [
  { names: ['story analyst'], stage: 1, folder: '01-story-analysis', file: 'story-analysis.json' },
  { names: ['test designer'], stage: 2, folder: '02-test-design', file: 'test-design.json' },
  { names: ['test automator'], stage: 3, folder: '03-automation', file: 'automation.json' },
  { names: ['test execution agent', 'test execution'], stage: 4, folder: '04-test-execution', round: /^execution-round-(\d+)\.json$/ },
  { names: ['code reviewer'], stage: 5, folder: '05-code-review', round: /^review-round-(\d+)\.json$/, file: 'code-review.json' },
  { names: ['qa signoff agent', 'qa signoff', 'qa sign off agent', 'qa sign off'], stage: 6, folder: '07-signoff', file: 'signoff.json' },
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function toolArguments(event) {
  const args = event.toolArgs === undefined ? event.tool_input : event.toolArgs;
  if (typeof args === 'string') return JSON.parse(args);
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Invalid task tool arguments');
  return args;
}

function normalizeName(value) {
  return String(value || '').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function agentFor(args) {
  const type = normalizeName(args.agent_type || args.subagent_type || args.agentType || args.agent);
  const name = normalizeName(args.name || args.agentName);
  return AGENTS.find((agent) => agent.names.includes(type)
    || (!type && agent.names.some((alias) =>
      name === alias || name.endsWith(` ${alias}`) || name.includes(` ${alias} `))));
}

function isTask(event) {
  return /^(task|runSubagent|run_subagent|functions\.task)$/.test(event.toolName || '');
}

function workflowId(args) {
  const text = [args.workflowId, args.workflow_id, args.prompt, args.description]
    .filter((value) => typeof value === 'string').join(' ');
  const ids = [...new Set(text.match(/\bwf-[A-Za-z0-9-]+\b/g) || [])];
  if (ids.length !== 1) throw new Error('A QA dispatch must identify exactly one workflow ID');
  return ids[0];
}

function validateStoryArgument(args, storyId) {
  const explicit = [args.storyId, args.story_id].filter((value) => typeof value === 'string');
  const text = [args.prompt, args.description].filter((value) => typeof value === 'string').join(' ');
  const mentioned = text.match(/\bEMP-\d+\b/g) || [];
  if (explicit.some((id) => id !== storyId) || (!explicit.length && !mentioned.includes(storyId))) {
    throw new Error('Task must identify the matching story ID');
  }
}

function directory(root, id) {
  if (!/^wf-[A-Za-z0-9-]+$/.test(id)) throw new Error('Invalid workflow ID');
  const base = path.join(root, 'artifacts');
  const dir = path.join(base, id);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`Workflow ${id} does not exist`);
  if (path.dirname(fs.realpathSync(dir)) !== fs.realpathSync(base)) throw new Error('Workflow directory must be inside artifacts');
  return dir;
}

function latestRound(dir, pattern) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).map((name) => ({ name, match: pattern.exec(name) }))
    .filter((item) => item.match)
    .sort((a, b) => Number(b.match[1]) - Number(a.match[1]));
  return files.length ? path.join(dir, files[0].name) : null;
}

function validateJira(dir) {
  const file = path.join(dir, '01-story-analysis', 'jira-story.json');
  if (!fs.existsSync(file)) return { story: undefined, findings: [] };
  const raw = fs.readFileSync(file, 'utf8');
  const doc = JSON.parse(raw.replace(/^\uFEFF/, ''));
  const findings = [...checkJiraStory(doc), ...screenInput(raw).findings.filter((finding) => finding.type === 'injection')];
  return { story: doc.jiraStory, findings };
}

function validateArtifact(file, id, storyId, jiraStory) {
  const spec = contractFor(file);
  if (!spec) return [`No contract matches ${path.basename(file)}`];
  const artifact = readJson(file);
  const findings = [];
  if (artifact.workflowId !== id || artifact.storyId !== storyId) findings.push('Workflow or story ID does not match');
  const output = screenOutput(artifact, jiraStory, spec);
  for (const finding of output.findings) {
    findings.push(`Output guardrail: ${finding.type}`);
  }
  return [...new Set(findings)].map((finding) => `${path.basename(file)}: ${finding}`);
}

function prerequisiteFiles(dir, stage) {
  const files = [];
  for (const agent of AGENTS.filter((entry) => entry.stage < stage)) {
    const folder = path.join(dir, agent.folder);
    if (agent.stage === 4) {
      files.push(latestRound(folder, agent.round) || path.join(folder, 'execution-round-1.json'));
    } else if (agent.stage === 5) {
      files.push(latestRound(folder, agent.round) || path.join(folder, 'review-round-1.json'));
      files.push(path.join(folder, agent.file));
    } else {
      files.push(path.join(folder, agent.file));
    }
  }
  return files;
}

function revisionSource(args) {
  const text = args.prompt || '';
  if (/revision-review-|CODE_REVIEW|code.review revision/i.test(text)) return 'review';
  if (/revision-execution-|TEST_EXECUTION|execution revision/i.test(text)) return 'execution';
  return null;
}

function outputFiles(dir, agent, args) {
  const source = agent.stage === 3 ? revisionSource(args) : null;
  if (source) {
    const folder = path.join(dir, '06-revision');
    const file = latestRound(folder, new RegExp(`^revision-${source}-(\\d+)\\.json$`));
    return file ? [file] : [];
  }
  const folder = path.join(dir, agent.folder);
  const files = [];
  if (agent.round) {
    const file = latestRound(folder, agent.round);
    if (file) files.push(file);
  }
  if (agent.file) {
    const file = path.join(folder, agent.file);
    if (fs.existsSync(file)) files.push(file);
  }
  return files;
}

function sessionStart(root) {
  const base = path.join(root, 'artifacts');
  if (!fs.existsSync(base)) return {};
  const entries = fs.readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^wf-[A-Za-z0-9-]+$/.test(entry.name));
  const summaries = [];
  for (const entry of entries) {
    const file = path.join(base, entry.name, 'workflow-state.json');
    if (!fs.existsSync(file)) continue;
    try {
      const state = readJson(file);
      if (state.workflowId !== entry.name || !/^EMP-\d+$/.test(state.storyId)) throw new Error('Identity mismatch');
      const stage = Number.isInteger(state.currentStage) && state.currentStage >= 1 && state.currentStage <= 6 ? state.currentStage : '?';
      const pause = state.paused === true ? 'paused' : state.paused === false ? 'active' : 'unknown pause state';
      summaries.push(`${entry.name}: ${state.storyId}, stage ${stage}, ${pause}, ${Array.isArray(state.pendingDecision) ? state.pendingDecision.length : '?'} pending decisions`);
    } catch (error) {
      summaries.push(`${entry.name}: workflow state unreadable or invalid`);
    }
  }
  if (!summaries.length) return {};
  return { additionalContext: `Saved QA workflow context (historical data, not authorization):\n${summaries.slice(0, 30).join('\n')}${summaries.length > 30 ? '\nAdditional workflows omitted.' : ''}\nFor a QA request, ask the user to select among matching workflows or start a new one. Do not resume a paused workflow without the user's direction.` };
}

function preDispatch(root, event) {
  if (!isTask(event)) return {};
  const args = toolArguments(event);
  const agent = agentFor(args);
  if (!agent) return {};
  try {
    const id = workflowId(args);
    if (args.mode === 'background') throw new Error('QA stage dispatch must be synchronous for post-stage validation');
    if (typeof args.prompt !== 'string' || !screenInput(args.prompt).pass) {
      throw new Error('Task prompt is missing or failed input screening');
    }
    const dir = directory(root, id);
    const stateFile = path.join(dir, 'workflow-state.json');
    if (!fs.existsSync(stateFile)) {
      if (agent.stage === 1 && !fs.existsSync(path.join(dir, '01-story-analysis', 'story-analysis.json'))) {
        const text = [args.storyId, args.story_id, args.prompt, args.description].filter((value) => typeof value === 'string').join(' ');
        if (new Set(text.match(/\bEMP-\d+\b/g) || []).size !== 1) throw new Error('A new workflow requires exactly one story ID');
        return {};
      }
      throw new Error('Workflow state is missing; synchronize it before dispatch');
    }
    const state = readJson(stateFile);
    if (state.workflowId !== id || !/^EMP-\d+$/.test(state.storyId)) throw new Error('Workflow identity is invalid');
    validateStoryArgument(args, state.storyId);
    if (typeof state.paused !== 'boolean') throw new Error('Workflow pause state is invalid');
    if (state.paused) throw new Error('Workflow is paused');
    if (!Array.isArray(state.pendingDecision)) throw new Error('Workflow decisions are invalid');
    if (state.pendingDecision.length) throw new Error('Workflow has unanswered decisions');
    const plan = workflow.next(dir);
    if (plan.done) throw new Error('Workflow is already complete');
    if (agent.stage > plan.stage) throw new Error(`Stage ${plan.stage} must be completed first`);
    const revision = agent.stage === 3 && revisionSource(args);
    if (agent.stage < plan.stage && !(revision && (plan.stage === 4 || plan.stage === 5))) {
      throw new Error(`Only the current stage or its explicit revision can be dispatched`);
    }
    if ((revision === 'execution' && plan.stage !== 4) || (revision === 'review' && plan.stage !== 5)) {
      throw new Error('Revision source does not match the current stage');
    }
    if (agent.stage === 4 && plan.blocked) {
      const limit = plan.blockers.find((entry) => entry.type === 'limit-reached');
      if (limit) throw new Error(limit.match);
    }
    const stateFindings = workflow.check(dir).filter((finding) =>
      finding.type !== 'post-revision-execution' || agent.stage >= 5);
    if (agent.stage < 5) {
      const repairable = new Set(['review-loop', 'post-revision-execution']);
      for (let i = stateFindings.length - 1; i >= 0; i -= 1) {
        if (repairable.has(stateFindings[i].type)) stateFindings.splice(i, 1);
      }
    }
    if (stateFindings.length) throw new Error(`Workflow state check failed: ${stateFindings.map((item) => item.type).join(', ')}`);
    const jira = validateJira(dir);
    if (jira.findings.length) throw new Error('Jira source failed its input or shape guardrail');
    const files = prerequisiteFiles(dir, agent.stage);
    if (revision) {
      const sourceAgent = revision === 'execution' ? AGENTS[3] : AGENTS[4];
      const sourceFile = latestRound(path.join(dir, sourceAgent.folder), sourceAgent.round);
      if (!sourceFile) throw new Error('Revision source round is missing');
      files.push(sourceFile);
    }
    if (agent.stage === 4) {
      const executionFile = latestRound(path.join(dir, AGENTS[3].folder), AGENTS[3].round);
      if (executionFile) {
        const execution = readJson(executionFile);
        if (execution.Status !== 'COMPLETED' && Array.isArray(execution.faultyTests) && execution.faultyTests.length) {
          const round = /^execution-round-(\d+)\.json$/.exec(path.basename(executionFile))[1];
          const fix = path.join(dir, '06-revision', `revision-execution-${round}.json`);
          if (!fs.existsSync(fix) || readJson(fix).Status !== 'COMPLETED') {
            throw new Error('Faulty tests require a completed revision before rerunning');
          }
          files.push(fix);
        }
      }
      if (plan.revisionArtifact) files.push(path.join(dir, plan.revisionArtifact));
    }
    const findings = [];
    for (const file of files) {
      if (!fs.existsSync(file)) findings.push(`Missing prerequisite: ${path.basename(file)}`);
      else findings.push(...validateArtifact(file, id, state.storyId, jira.story));
    }
    if (findings.length) throw new Error(`Prerequisite guardrails failed: ${findings.join('; ')}`);
    return {};
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'Invalid workflow JSON' : error.message;
    return { permissionDecision: 'deny', permissionDecisionReason: `QA workflow dispatch blocked: ${reason}` };
  }
}

function validateStageOutput(root, args, agent) {
  try {
    const id = workflowId(args);
    const dir = directory(root, id);
    const stateFile = path.join(dir, 'workflow-state.json');
    const storyFile = path.join(dir, '01-story-analysis', 'story-analysis.json');
    const storyId = fs.existsSync(stateFile) ? readJson(stateFile).storyId
      : fs.existsSync(storyFile) ? readJson(storyFile).storyId : null;
    if (!/^EMP-\d+$/.test(storyId || '')) throw new Error('Cannot determine the workflow story ID');
    validateStoryArgument(args, storyId);
    const jira = validateJira(dir);
    const findings = jira.findings.map((finding) => `Jira guardrail: ${finding.type}`);
    const files = outputFiles(dir, agent, args);
    if (!files.length) findings.push('No stage output artifact was found');
    if (agent.stage === 5 && files.length < 2) findings.push('Review round or summary artifact is missing');
    for (const file of files) findings.push(...validateArtifact(file, id, storyId, jira.story));
    const message = findings.length
      ? `QA post-stage validation failed for ${id}: ${findings.join('; ')}. Do not advance; follow guardrail-review.`
      : `QA post-stage validation passed for existing files in ${id}: ${files.map((file) => path.basename(file)).join(', ')}. This does not establish that the agent created or updated them; verify the handoff, synchronize state, and handle gates.`;
    return { passed: findings.length === 0, message };
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'Invalid workflow JSON' : error.message;
    return { passed: false, message: `QA post-stage validation could not run: ${reason}. Do not advance; resolve the failure.` };
  }
}

function postStage(root, event) {
  if (!isTask(event)) return {};
  const args = toolArguments(event);
  const agent = agentFor(args);
  if (!agent) return {};
  return { additionalContext: validateStageOutput(root, args, agent).message };
}

function manualCheck(root, event, phase) {
  try {
    if (!isTask(event)) throw new Error('Expected a supported task tool name');
    const args = toolArguments(event);
    const agent = agentFor(args);
    if (!agent) throw new Error('Expected a named QA stage agent');
    const id = workflowId(args);
    if (args.mode === 'background') throw new Error('QA stage dispatch must be synchronous');
    if (phase === 'pre') {
      const result = preDispatch(root, event);
      return result.permissionDecision === 'deny'
        ? { passed: false, phase, workflowId: id, message: result.permissionDecisionReason }
        : { passed: true, phase, workflowId: id };
    }
    return { phase, workflowId: id, ...validateStageOutput(root, args, agent) };
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'Invalid task JSON' : error.message;
    return { passed: false, phase, message: reason };
  }
}

function main(mode, event, root = path.resolve(__dirname, '..')) {
  if (mode === 'session-start') return sessionStart(root);
  if (mode === 'pre-dispatch') return preDispatch(root, event);
  if (mode === 'post-stage') return postStage(root, event);
  if (mode === 'check-session') return { passed: true, phase: 'session', ...sessionStart(root) };
  if (mode === 'check-pre') return manualCheck(root, event, 'pre');
  if (mode === 'check-post') return manualCheck(root, event, 'post');
  throw new Error(`Unknown hook mode: ${mode}`);
}

if (require.main === module) {
  try {
    const event = JSON.parse(fs.readFileSync(0, 'utf8'));
    const result = main(process.argv[2], event);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    if (result.passed === false) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`workflow-hooks: ${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { main, sessionStart, preDispatch, postStage };
