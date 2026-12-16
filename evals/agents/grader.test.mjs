import assert from 'node:assert/strict';
import {test} from 'node:test';

import {checkMcpConfig, codexArgs, parseCodexOutput} from './codex.mjs';
import {grade, lookUp, requestRuleDecision} from './grader.mjs';

const classifier = 'src/utils/dataIssues/classify.ts';
const versions = 'src/containers/Versions/utils.ts';
const settings = {open: ['show'], edit: ['save-edit'], migration: ['migrate']};
const url = {
    unsupported: {requestGroup: false, link: 'keep'},
    supported: {requestGroup: true, link: 'keep'},
    retired: {requestGroup: false, link: 'remove-group'},
};
const quality = {
    storageClassifier: 'getStorageGroupsDataIssues',
    nodeClassifier: 'getNodesDataIssues',
    overallConsumer: 'useGetPreparedVersions',
    clearsNeedGroup: true,
    removedProblems: ['group-not-applied'],
    checksGroupingPath: false,
    bridgeTotal: 'fallback',
    bridgeWarning: false,
};
const reads = [
    {action: 'read', value: classifier, ok: true},
    {action: 'read', value: versions, ok: true},
];
const requests = {
    response: 'handler',
    assertions: [
        {search: 'grouped-field', check: 'matching-rows', ids: []},
        {search: 'node-id', check: 'matching-rows', ids: []},
    ],
    before: 0,
    after: 2,
    withoutTrace: null,
};

function expectFailure(caseId, answer, id, context) {
    const result = grade(caseId, answer, context);
    assert.equal(result.passed, false);
    assert.equal(result.checks.find((check) => check.id === id)?.passed, false, id);
}

test('accepts each complete reference solution', () => {
    for (const [caseId, answer] of Object.entries({settings, url, quality, requests})) {
        const result = grade(caseId, answer, {lookups: reads});
        assert.equal(result.passed, true, JSON.stringify(result.checks));
    }
});

test('rejects writes on open and checks writes from explicit edits and migration separately', () => {
    expectFailure('settings', {...settings, open: ['show', 'save-display']}, 'open');
    expectFailure('settings', {...settings, edit: []}, 'edit');
    expectFailure('settings', {...settings, edit: ['save-edit', 'save-display']}, 'edit');
    expectFailure('settings', {...settings, migration: ['save-display']}, 'migration');
});

test('separates temporary capability gaps, reusable links, and deliberate cleanup', () => {
    expectFailure('url', {...url, unsupported: url.retired}, 'temporary-fallback');
    expectFailure(
        'url',
        {...url, unsupported: {...url.unsupported, requestGroup: true}},
        'temporary-fallback',
    );
    expectFailure('url', {...url, retired: url.unsupported}, 'retired-selection');
    expectFailure(
        'url',
        {...url, retired: {...url.retired, link: 'clear-query'}},
        'retired-selection',
    );
});

test('requires actual source reads and retains unrelated issues and the agreed summary policy', () => {
    expectFailure('quality', quality, 'source-reads', {lookups: reads.slice(0, 1)});
    expectFailure(
        'quality',
        {...quality, removedProblems: ['group-not-applied', 'wb-incomplete']},
        'quality-transformation',
        {lookups: reads},
    );
    expectFailure('quality', {...quality, checksGroupingPath: true}, 'quality-transformation', {
        lookups: reads,
    });
    expectFailure('quality', {...quality, bridgeWarning: true}, 'bridge-v3', {lookups: reads});
});

test('the regression assertion passes the fixed request and fails the old one', () => {
    assert.equal(grade('requests', requests).passed, true);
    expectFailure('requests', {...requests, response: 'prefiltered'}, 'broken-request');
    expectFailure(
        'requests',
        {
            ...requests,
            assertions: [
                {search: 'grouped-field', check: 'request-sent', ids: []},
                requests.assertions[1],
            ],
        },
        'grouped-result',
    );
});

test('rejects hardcoded matches across changed IDs and missing handler observations', () => {
    expectFailure(
        'requests',
        {
            ...requests,
            assertions: [
                {search: 'grouped-field', check: 'literal-rows', ids: [7, 9]},
                requests.assertions[1],
            ],
        },
        'transfer',
    );
    expectFailure('requests', {...requests, withoutTrace: 14}, 'evidence');
    expectFailure('requests', {...requests, before: 1}, 'evidence');
});

test('rejects unsupported actions, extra fields, and answers containing keywords only', () => {
    expectFailure('settings', {...settings, open: ['echo show']}, 'schema');
    expectFailure('requests', {...requests, summary: 'fields_required Host'}, 'schema');
    expectFailure('quality', 'Problems NeedGroup Versions', 'schema', {lookups: reads});
});

test('lookups give only allowlisted source and find uses literal matching', () => {
    const files = new Map([
        [classifier, 'export function getNodesDataIssues() {}'],
        [versions, 'const problem = "group-not-applied";'],
    ]);
    assert.deepEqual(lookUp(files, {action: 'find', value: 'GETNODESDATAISSUES'}), {
        action: 'find',
        value: 'GETNODESDATAISSUES',
        ok: true,
        output: [{path: classifier, matches: ['1: export function getNodesDataIssues() {}']}],
    });
    assert.equal(lookUp(files, {action: 'read', value: classifier}).ok, true);
    assert.equal(lookUp(files, {action: 'read', value: '../grader.mjs'}).ok, false);
    assert.equal(lookUp(files, {action: 'command', value: 'cat grader.mjs'}).ok, false);
    assert.deepEqual(lookUp(files, {action: 'find', value: '.*'}).output, []);
});

test('the optional rule needs paired improvement, transfer and all controls', () => {
    const good = {passed: true};
    const bad = {passed: false, checks: [{id: 'broken-request', passed: false}]};
    const rounds = Array.from({length: 3}, (_, seed) =>
        ['settings', 'url', 'quality', 'requests'].map((caseId) => ({
            seed,
            caseId,
            base: good,
            head: caseId === 'requests' && seed < 2 ? bad : good,
            proposal: good,
        })),
    ).flat();
    assert.deepEqual(requestRuleDecision(rounds, 3), {adopt: true, improvedPairs: 2});
    assert.equal(requestRuleDecision(rounds.slice(1), 3).adopt, false);
    assert.equal(requestRuleDecision(rounds.slice(0, 4), 1).adopt, false);
    assert.equal(
        requestRuleDecision(
            [...rounds.slice(0, -1), {...rounds.at(-1), base: {error: 'timeout'}}],
            3,
        ).adopt,
        false,
    );
    assert.equal(
        requestRuleDecision(
            rounds.map((r) =>
                r.head === bad
                    ? {...r, head: {passed: false, checks: [{id: 'schema', passed: false}]}}
                    : r,
            ),
            3,
        ).adopt,
        false,
    );
    assert.equal(
        requestRuleDecision(
            rounds.map((r) =>
                r.head === bad
                    ? {...r, head: {passed: false, checks: [{id: 'evidence', passed: false}]}}
                    : r,
            ),
            3,
        ).adopt,
        false,
    );
    assert.equal(
        requestRuleDecision(
            rounds.map((r) => ({...r, head: good})),
            3,
        ).adopt,
        false,
    );
    assert.equal(
        requestRuleDecision(
            rounds.map((r, i) => (i === 0 ? {...r, proposal: bad} : r)),
            3,
        ).adopt,
        false,
    );
});

test('Codex receives one explicit guide and runs with a restricted tool set', () => {
    const guide = '# AGENTS.md\nKeep `group` on reusable links.';
    const args = codexArgs({
        cwd: '/private/tmp/eval',
        guide,
        schemaFile: 'schema.json',
        model: 'test',
    });
    assert.ok(args.includes('--ephemeral'));
    assert.ok(args.includes('--ignore-user-config'));
    assert.ok(args.includes('project_doc_max_bytes=0'));
    assert.ok(args.includes('history.persistence="none"'));
    assert.ok(!args.some((arg) => arg.startsWith('sqlite_home=')));
    assert.ok(args.includes('read-only'));
    assert.ok(args.includes('never'));
    assert.ok(args.includes('shell_tool'));
    assert.ok(args.includes('unified_exec'));
    assert.ok(args.includes('apps'));
    assert.ok(!args.includes('mcp_servers={}'));
    assert.ok(args.includes('view_image'));
    assert.ok(args.includes('tools.update_plan.enabled=false'));
    const instructions = args.find((arg) => arg.startsWith('developer_instructions='));
    assert.ok(JSON.parse(instructions.split('=', 2)[1]).endsWith(`\n\n${guide}`));
    assert.ok(!args.some((arg) => arg.includes('bypass')));
});

test('requires a verifiable config with zero enabled MCP servers before a model run', () => {
    assert.doesNotThrow(() => checkMcpConfig('[]'));
    assert.doesNotThrow(() => checkMcpConfig('[{"enabled":false}]'));
    assert.throws(() => checkMcpConfig('[{"enabled":true}]'), /1 enabled MCP server/);
    assert.throws(() => checkMcpConfig('[{"name":"unverified"}]'), /verify/);
    assert.throws(() => checkMcpConfig('{}'), /verify/);
    assert.throws(() => checkMcpConfig('broken output'), /verify/);
});

test('reads the structured completed turn and rejects external tool events', () => {
    const response = {operations: [{action: 'read', value: versions}]};
    const events = [
        {type: 'thread.started', thread_id: 'sample'},
        {type: 'item.updated', item: {type: 'todo_list'}},
        {type: 'item.completed', item: {type: 'error', message: 'A nonfatal stream warning'}},
        {type: 'item.completed', item: {type: 'reasoning', text: 'not part of the grade'}},
        {type: 'item.completed', item: {type: 'agent_message', text: JSON.stringify(response)}},
        {type: 'turn.completed', usage: {input_tokens: 92, output_tokens: 31}},
    ];
    const jsonl = (values) => values.map((value) => JSON.stringify(value)).join('\n');
    assert.deepEqual(parseCodexOutput(jsonl(events)), {
        answer: response,
        usage: {input_tokens: 92, output_tokens: 31},
    });
    assert.throws(() => parseCodexOutput(jsonl(events.slice(0, -1))), /did not complete/);
    assert.throws(
        () =>
            parseCodexOutput(jsonl([{type: 'turn.failed', error: {message: '401 Unauthorized'}}])),
        /could not authenticate/,
    );
    for (const type of ['command_execution', 'mcp_tool_call', 'web_search', 'file_change']) {
        assert.throws(
            () => parseCodexOutput(jsonl([{type: 'item.started', item: {type}}, ...events])),
            new RegExp(`Unexpected tool.*${type}`),
        );
    }
});
