import {execFile} from 'node:child_process';

const disabledFeatures = ['shell_tool', 'unified_exec', 'apps', 'multi_agent', 'skill_search'];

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
        'project_doc_max_bytes=0',
        '-c',
        'history.persistence="none"',
        '-c',
        'model_reasoning_effort="high"',
        '-c',
        `developer_instructions=${JSON.stringify(guide)}`,
        '-',
    ];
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
            throw new Error('Unexpected tool event in a restricted eval session.');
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
