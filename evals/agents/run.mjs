import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import process from 'node:process';
import {parseArgs} from 'node:util';

import {prompts, requestRule, sourcePaths} from './cases.mjs';
import {runCodex, verifyNoMcp} from './codex.mjs';
import {
    CLASSIFIER,
    VERSIONS,
    answerSchemas,
    grade,
    lookUp,
    lookupSchema,
    matchesSchema,
    requestRuleDecision,
} from './grader.mjs';

const usageText =
    'npm run eval:agents -- --base <ref> --head <ref> --repeats 3 [--model gpt-5.6-sol] [--probe-request-rule]';
const caseIds = Object.keys(prompts);
const worktree = process.cwd();
const wiringRule =
    '- For route/state/persistence/API wiring, verify the integration path, not only a new helper or component in isolation.';

function options() {
    const {values} = parseArgs({
        options: {
            base: {type: 'string'},
            head: {type: 'string'},
            model: {type: 'string', default: 'gpt-5.6-sol'},
            repeats: {type: 'string', default: '1'},
            case: {type: 'string', multiple: true},
            'probe-request-rule': {type: 'boolean'},
            help: {type: 'boolean'},
        },
    });
    if (values.help) {
        return undefined;
    }
    const repeats = Number(values.repeats);
    const cases = values.case ?? caseIds;
    if (
        !values.base ||
        !values.head ||
        !/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(values.model) ||
        !Number.isInteger(repeats) ||
        repeats < 1 ||
        repeats > 10 ||
        !cases.every((id) => caseIds.includes(id)) ||
        new Set(cases).size !== cases.length
    ) {
        throw new Error(usageText);
    }
    return {...values, repeats, cases};
}

function git(...args) {
    return execFileSync('git', args, {cwd: worktree, encoding: 'utf8'});
}

function commit(ref) {
    return git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim();
}

function proposedGuide(guide) {
    if (guide.split(wiringRule).length !== 2 || guide.includes(requestRule)) {
        throw new Error(
            'The request-rule probe requires the original integration check in the head guide.',
        );
    }
    return guide.replace(wiringRule, `${wiringRule} ${requestRule}`);
}

function traceMetrics(lookups) {
    const read = new Set();
    let beforeBoth = null;
    let searches = 0;
    let filesRead = 0;
    for (const {action, value, ok} of lookups) {
        if (action === 'find') {
            searches++;
        }
        if (action === 'read' && ok) {
            filesRead++;
            read.add(value);
            if (read.has(CLASSIFIER) && read.has(VERSIONS)) {
                beforeBoth ??= searches;
            }
        }
    }
    return {searches, filesRead, searchesBeforeBothSources: beforeBoth};
}

async function evaluate({caseId, seed, files, ask}) {
    const started = Date.now();
    const lookups = [];
    const usage = [];
    async function query(schemaName, prompt) {
        const reply = await ask(schemaName, prompt);
        if (reply.usage) {
            usage.push(reply.usage);
        }
        return reply.answer;
    }

    const prompt = `${prompts[caseId]}\n\nUse the selected repository guide. Run no direct tools. Return the requested JSON.`;
    if (caseId === 'quality') {
        for (let round = 0; round < 3 && lookups.length < 16; round++) {
            const evidence = JSON.stringify(lookups);
            const response = await query(
                'lookup',
                'Choose broker requests for a later task. The runner executes them after this JSON reply.\n' +
                    `Task: ${prompts[caseId]}\nRequest find (literal, case insensitive) or read (exact relative path) ` +
                    `through the broker. Return up to ${16 - lookups.length} operations, or [] when ready.\n` +
                    `Previous broker results: ${evidence}`,
            );
            if (
                !matchesSchema(lookupSchema, response) ||
                response.operations.length + lookups.length > 16
            ) {
                throw new Error('The model returned an invalid source lookup batch.');
            }
            if (!response.operations.length) {
                break;
            }
            lookups.push(...response.operations.map((operation) => lookUp(files, operation)));
            if (traceMetrics(lookups).searchesBeforeBothSources !== null) {
                break;
            }
        }
    }
    const context = lookups.length
        ? `\n\nPublic source observations: ${JSON.stringify(lookups)}`
        : '';
    const answer = await query(caseId, prompt + context);
    return {
        ...grade(caseId, answer, {seed, lookups}),
        answer,
        lookups: lookups.map(({action, value, ok}) => ({action, value, ok})),
        metrics: {...traceMetrics(lookups), elapsedMs: Date.now() - started, usage},
    };
}

async function run(input) {
    const base = commit(input.base);
    const head = commit(input.head);
    const guides = {
        base: git('show', `${base}:AGENTS.md`),
        head: git('show', `${head}:AGENTS.md`),
    };
    if (input['probe-request-rule']) {
        guides.proposal = proposedGuide(guides.head);
    }
    const files = input.cases.includes('quality')
        ? new Map(sourcePaths.map((path) => [path, git('show', `${head}:${path}`)]))
        : new Map();
    const codexVersion = execFileSync('codex', ['--version'], {encoding: 'utf8'}).trim();
    const cwd = await mkdtemp(join(tmpdir(), 'agents-eval-'));
    const rounds = [];
    let status = 'complete';
    let environmentError;
    try {
        try {
            verifyNoMcp(cwd);
        } catch (error) {
            environmentError = error.message;
            status = 'incomplete';
            process.stderr.write(`${environmentError}\n`);
        }

        const schemas = {...answerSchemas, lookup: lookupSchema};
        if (status === 'complete') {
            for (const [name, schema] of Object.entries(schemas)) {
                await writeFile(join(cwd, `${name}.json`), JSON.stringify(schema));
            }
        }

        for (let seed = 1; seed <= input.repeats && status === 'complete'; seed++) {
            for (const caseId of input.cases) {
                const entries = Object.entries(guides);
                const ordered = seed % 2 ? entries : entries.toReversed();
                const results = await Promise.allSettled(
                    ordered.map(([, guide]) =>
                        evaluate({
                            caseId,
                            seed,
                            files,
                            ask: (schema, prompt) =>
                                runCodex(
                                    {
                                        cwd,
                                        guide,
                                        model: input.model,
                                        schemaFile: join(cwd, `${schema}.json`),
                                    },
                                    prompt,
                                ),
                        }),
                    ),
                );
                const arms = Object.fromEntries(
                    ordered.map(([key], i) => [
                        key,
                        results[i].status === 'fulfilled'
                            ? results[i].value
                            : {error: results[i].reason.message},
                    ]),
                );
                rounds.push({seed, caseId, ...arms});
                const outcomes = Object.entries(arms)
                    .map(
                        ([key, result]) =>
                            `${key}=${result.error ?? (result.passed ? 'pass' : 'fail')}`,
                    )
                    .join(' ');
                process.stderr.write(`[${seed}/${input.repeats}] ${caseId} ${outcomes}\n`);
                if (results.some((r) => r.status === 'rejected')) {
                    status = 'incomplete';
                    break;
                }
            }
        }
    } finally {
        await rm(cwd, {recursive: true, force: true});
    }
    const report = {
        status,
        environmentError,
        base,
        head,
        source: head,
        model: input.model,
        effort: 'high',
        codexVersion,
        repeats: input.repeats,
        cases: input.cases,
        guideDigests: Object.fromEntries(
            Object.entries(guides).map(([name, text]) => [
                name,
                createHash('sha256').update(text).digest('hex'),
            ]),
        ),
        rounds,
        ...(guides.proposal ? {requestRule: requestRuleDecision(rounds, input.repeats)} : {}),
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (status !== 'complete') {
        process.exitCode = 1;
    }
}

try {
    const input = options();
    if (input) {
        await run(input);
    } else {
        process.stdout.write(`${usageText}\n`);
    }
} catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
}
