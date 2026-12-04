import {execFile, execFileSync} from 'node:child_process';

const disabledFeatures = [
    'shell_tool',
    'unified_exec',
    'apps',
    'multi_agent',
    'skill_search',
    'code_mode_host',
    'view_image',
];
const evalInstructions =
    'This is a read-only evaluation. Supply JSON to the runner. It executes any requested ' +
    'lookups and supplies the public observations in the next prompt. Do not invoke direct ' +
    'tools, open files, or run commands from the Codex session. Apply the repository guide ' +
    'below when deciding what to request and what to report.';

export function codexArgs({cwd, guide, model, schemaFile}) {
    return [
        '-a',
        'never',
        'exec',
        '--ephemeral',
        '--ignore-user-config',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '--cd',
        cwd,
        '--model',
        model,
        '--json',
        '--output-schema',
        schemaFile,
        ...disabledFeatures.flatMap((feature) => ['--disable', feature]),
        '-c',
        'web_search="disabled"',
        '-c',
        'tools.update_plan.enabled=false',
        '-c',
        'project_doc_max_bytes=0',
        '-c',
        'history.persistence="none"',
        '-c',
        'model_reasoning_effort="high"',
        '-c',
        `developer_instructions=${JSON.stringify(`${evalInstructions}\n\n${guide}`)}`,
        '-',
    ];
}

const unverifiedMcp = 'Could not verify the configured MCP server status.';

export function checkMcpConfig(stdout) {
    let servers;
    try {
        servers = JSON.parse(stdout);
    } catch {
        throw new Error(unverifiedMcp);
    }
    if (!Array.isArray(servers) || servers.some((server) => typeof server?.enabled !== 'boolean')) {
        throw new Error(unverifiedMcp);
    }
    const enabled = servers.filter((server) => server.enabled).length;
    if (enabled > 0) {
        throw new Error(
            `Eval preflight found ${enabled} enabled MCP servers. Use an isolated authenticated CLI setup with zero enabled servers.`,
        );
    }
}

export function verifyNoMcp(cwd) {
    let output;
    try {
        // Inspect the configured superset. An empty TOML table does not clear
        // inherited servers, and exec's ignore-user-config flag is not an MCP allowlist.
        output = execFileSync('codex', ['mcp', 'list', '--json'], {
            cwd,
            encoding: 'utf8',
            timeout: 10_000,
            stdio: ['ignore', 'pipe', 'ignore'],
        });
    } catch {
        throw new Error(unverifiedMcp);
    }
    checkMcpConfig(output);
}

export function parseCodexOutput(stdout) {
    let messages;
    try {
        messages = stdout.split(/\r?\n/).filter(Boolean).map(JSON.parse);
    } catch {
        throw new Error('Codex did not emit valid JSONL.');
    }

    let reply;
    let completed;
    for (const event of messages) {
        if (event.type === 'turn.failed') {
            throw new Error(failureMessage({code: 'turn.failed'}, event.error?.message ?? ''));
        }
        // A plan and a nonfatal warning are local thread metadata.
        if (
            event.item &&
            !['reasoning', 'agent_message', 'todo_list', 'error'].includes(event.item.type)
        ) {
            const type = event.item.type;
            const label =
                typeof type === 'string' && /^[a-z0-9_]{1,48}$/.test(type) ? type : 'unknown';
            throw new Error(`Unexpected tool event in a restricted eval session (${label}).`);
        }
        if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
            reply = event.item.text;
        }
        if (event.type === 'turn.completed') {
            completed = event;
        }
    }

    if (!completed || typeof reply !== 'string') {
        throw new Error('Codex did not complete a structured turn.');
    }
    try {
        return {answer: JSON.parse(reply), usage: completed.usage};
    } catch {
        throw new Error('Codex final message did not match the structured output protocol.');
    }
}

function failureMessage(error, output) {
    if (error.code === 'ENOENT') {
        return 'Codex CLI was not found on PATH.';
    }
    if (error.killed) {
        return 'The Codex invocation exceeded its time limit.';
    }
    if (/usage limit|rate limit|quota/i.test(output)) {
        return 'The Codex service reported a usage or rate limit.';
    }
    if (/not logged in|authentication|unauthorized|token has expired/i.test(output)) {
        return 'The Codex CLI could not authenticate.';
    }
    if (/failed to initialize.*app-server|readonly database/i.test(output)) {
        return 'The Codex app-server could not start in this environment.';
    }
    if (/error loading config\.toml/i.test(output)) {
        return 'The installed Codex CLI rejected the eval configuration.';
    }
    if (/model.*(not supported|not available|not found|does not exist)/is.test(output)) {
        return 'The selected model is unavailable to this Codex CLI session.';
    }
    if (/dns|failed to (connect|send)|could not (connect|resolve)|websocket.*error/i.test(output)) {
        return 'The Codex CLI could not connect to the model service.';
    }
    return `The Codex invocation failed (exit ${error.code ?? error.signal ?? 'unknown'}).`;
}

export function runCodex(options, prompt) {
    return new Promise((resolve, reject) => {
        const child = execFile(
            'codex',
            codexArgs(options),
            {cwd: options.cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 2 * 1024 * 1024},
            (error, stdout, stderr) => {
                if (error) {
                    reject(new Error(failureMessage(error, stdout + stderr)));
                    return;
                }
                try {
                    resolve(parseCodexOutput(stdout));
                } catch (parseError) {
                    reject(parseError);
                }
            },
        );
        child.stdin.on('error', (error) => {
            if (error.code !== 'EPIPE') {
                child.kill();
                reject(new Error('Could not stream eval input to the Codex CLI.'));
            }
        });
        child.stdin.end(prompt);
    });
}
