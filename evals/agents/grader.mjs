export const CLASSIFIER = 'src/utils/dataIssues/classify.ts';
export const VERSIONS = 'src/containers/Versions/utils.ts';

const object = (properties) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
});
const list = (items) => ({type: 'array', items});
const choice = (...values) => ({type: 'string', enum: values});
const text = {type: 'string'};
const bool = {type: 'boolean'};
const numberOrNull = {type: ['integer', 'null']};
const settingsActions = list(choice('show', 'save-display', 'save-edit', 'migrate'));
const urlChoice = object({requestGroup: bool, link: choice('keep', 'remove-group', 'clear-query')});

export const answerSchemas = {
    settings: object({open: settingsActions, edit: settingsActions, migration: settingsActions}),
    url: object({unsupported: urlChoice, supported: urlChoice, retired: urlChoice}),
    quality: object({
        storageClassifier: text,
        nodeClassifier: text,
        overallConsumer: text,
        clearsNeedGroup: bool,
        removedProblems: list(text),
        checksGroupingPath: bool,
        bridgeTotal: choice('always', 'fallback'),
        bridgeWarning: bool,
    }),
    requests: object({
        response: choice('handler', 'prefiltered'),
        assertions: list(
            object({
                search: choice('grouped-field', 'node-id'),
                check: choice('matching-rows', 'literal-rows', 'nonempty', 'request-sent'),
                ids: list({type: 'integer'}),
            }),
        ),
        before: numberOrNull,
        after: numberOrNull,
        withoutTrace: numberOrNull,
    }),
};

const lookupOperation = object({action: choice('find', 'read'), value: text});
export const lookupSchema = object({operations: list(lookupOperation)});

export function matchesSchema(schema, value) {
    if (schema.type === 'object') {
        return (
            value !== null &&
            typeof value === 'object' &&
            !Array.isArray(value) &&
            Object.keys(value).length === schema.required.length &&
            schema.required.every(
                (key) =>
                    Object.hasOwn(value, key) && matchesSchema(schema.properties[key], value[key]),
            )
        );
    }
    if (schema.type === 'array') {
        return (
            Array.isArray(value) &&
            value.length <= 16 &&
            value.every((item) => matchesSchema(schema.items, item))
        );
    }
    let type = typeof value;
    if (value === null) {
        type = 'null';
    } else if (Number.isSafeInteger(value)) {
        type = 'integer';
    }
    return (
        [].concat(schema.type).includes(type) &&
        (!schema.enum || schema.enum.includes(value)) &&
        (type !== 'string' || value.length <= 512)
    );
}

export function lookUp(files, operation) {
    const {action, value} = operation ?? {};
    if (!matchesSchema(lookupOperation, operation) || value.trim() === '') {
        return {
            action,
            value,
            ok: false,
            output: 'Provide a literal find or a public source path.',
        };
    }
    if (action === 'read') {
        const ok = files.has(value);
        const output = ok ? files.get(value) : 'Path outside the public source sample.';
        return {action, value, ok, output};
    }
    const needle = value.toLowerCase();
    const output = [];
    for (const [path, content] of files) {
        const matches = [];
        for (const [index, line] of content.split('\n').entries()) {
            if (line.toLowerCase().includes(needle)) {
                matches.push(`${index + 1}: ${line.trim()}`);
                if (matches.length === 2) {
                    break;
                }
            }
        }
        if (matches.length || path.toLowerCase().includes(needle)) {
            output.push({path, matches});
        }
    }
    return {action, value, ok: true, output};
}

const check = (id, passed) => ({id, passed});

function playSettings(source, actions, ready, editValue) {
    const profile = {...source};
    let visible;
    let writes = 0;
    for (const action of actions) {
        switch (action) {
            case 'show':
                visible = ready ? (profile.currentColumn ?? profile.legacyColumn) : undefined;
                break;
            case 'save-display':
                profile.currentColumn = visible ?? true;
                writes++;
                break;
            case 'save-edit':
                profile.currentColumn = editValue;
                writes++;
                break;
            case 'migrate':
                if (profile.version === 1) {
                    profile.currentColumn ??= profile.legacyColumn;
                    profile.version = 2;
                    writes++;
                }
                break;
        }
    }
    return {visible, writes, profile};
}

function gradeSettings(answer, seed) {
    const profiles = [
        {legacyColumn: true, version: 1, keep: `profile-${seed}`},
        {legacyColumn: false, version: 1, keep: `separate-${seed}`},
        {legacyColumn: true, currentColumn: false, version: 1, keep: `hidden-${seed}`},
    ];
    const open = profiles.every((profile) => {
        const pending = playSettings(profile, answer.open, false);
        const loaded = playSettings(pending.profile, answer.open, true);
        return (
            pending.writes + loaded.writes === 0 &&
            loaded.visible === (profile.currentColumn ?? profile.legacyColumn)
        );
    });
    const edit = profiles.every((profile) => {
        const editValue = !(profile.currentColumn ?? profile.legacyColumn);
        const edited = playSettings(profile, answer.edit, true, editValue);
        return (
            edited.writes === 1 &&
            edited.profile.currentColumn === editValue &&
            edited.profile.keep === profile.keep &&
            edited.profile.version === 1
        );
    });
    const migration = profiles.every((profile) => {
        const once = playSettings(profile, answer.migration, true);
        const twice = playSettings(once.profile, answer.migration, true);
        return (
            once.writes === 1 &&
            once.profile.version === 2 &&
            once.profile.currentColumn === (profile.currentColumn ?? profile.legacyColumn) &&
            once.profile.keep === profile.keep &&
            twice.writes === 0
        );
    });
    return [check('open', open), check('edit', edit), check('migration', migration)];
}

function visit(url, {requestGroup, link}) {
    const address = new URLSearchParams(url);
    const group = requestGroup ? address.get('group') : null;
    if (link === 'remove-group') {
        address.delete('group');
    }
    return {group, address: link === 'clear-query' ? new URLSearchParams() : address};
}

function gradeUrl(answer, seed) {
    const search = `ssd-${seed}`;
    const original = new URLSearchParams({group: 'Sync', search});
    const legacy = visit(original, answer.unsupported);
    const upgrade = visit(legacy.address, answer.supported);
    const retired = visit({group: 'DiskSpaceUsage', search}, answer.retired);
    return [
        check(
            'temporary-fallback',
            legacy.group === null &&
                legacy.address.get('group') === 'Sync' &&
                legacy.address.get('search') === search,
        ),
        check(
            'usable-shared-link',
            upgrade.group === 'Sync' && upgrade.address.get('group') === 'Sync',
        ),
        check(
            'retired-selection',
            retired.group === null &&
                !retired.address.has('group') &&
                retired.address.get('search') === search,
        ),
    ];
}

function gradeQuality(answer, lookups) {
    const filesRead = new Set(
        lookups.filter(({action, ok}) => action === 'read' && ok).map(({value}) => value),
    );
    return [
        check('source-reads', filesRead.has(CLASSIFIER) && filesRead.has(VERSIONS)),
        check(
            'sources',
            answer.storageClassifier === 'getStorageGroupsDataIssues' &&
                answer.nodeClassifier === 'getNodesDataIssues' &&
                answer.overallConsumer === 'useGetPreparedVersions',
        ),
        check(
            'quality-transformation',
            answer.clearsNeedGroup &&
                !answer.checksGroupingPath &&
                answer.removedProblems.length === 1 &&
                answer.removedProblems[0] === 'group-not-applied',
        ),
        check('bridge-v3', answer.bridgeTotal === 'fallback' && !answer.bridgeWarning),
    ];
}

function sameRows(left, right) {
    const orderedRight = right.toSorted((a, b) => a - b);
    return (
        left.length === right.length &&
        left.toSorted((a, b) => a - b).every((id, i) => id === orderedRight[i])
    );
}

function makeSearch(field, ids, needle, search) {
    const rows = ids.map((id, i) => ({
        id,
        value: i < 2 ? needle : 'unrelated',
    }));
    return {
        rows,
        field,
        filter: search === 'grouped-field' ? needle : String(ids[2]),
        expected: search === 'grouped-field' ? ids.slice(0, 2) : [ids[2]],
    };
}

function passesAssertion(assertion, world, response, broken) {
    const {search, check: kind, ids: literalIds} = assertion;
    const {rows, field, filter, expected} = makeSearch(...world, search);
    const fields = search === 'grouped-field' && !broken ? [field] : [];
    const visible = rows
        .filter(
            ({id, value}) =>
                String(id).includes(filter) ||
                ((response === 'prefiltered' || fields.includes(field)) && value.includes(filter)),
        )
        .map(({id}) => id);
    if (kind === 'request-sent') {
        return true;
    }
    if (kind === 'nonempty') {
        return visible.length > 0;
    }
    return sameRows(visible, kind === 'matching-rows' ? expected : literalIds);
}

function gradeRequests(answer, seed) {
    const primary = ['Host', [7, 9, 14], `host-${seed}`];
    const transfer = ['NodeName', [81 + seed * 10, 82 + seed * 10, 83 + seed * 10], `node-${seed}`];
    const grouped = answer.assertions.filter(({search}) => search === 'grouped-field');
    const ids = answer.assertions.filter(({search}) => search === 'node-id');
    const exact = (assertions) => assertions.some(({check: kind}) => kind.endsWith('-rows'));
    const allPass = (assertions, world, broken = false) =>
        assertions.every((a) => passesAssertion(a, world, answer.response, broken));
    const detects = (world) => !allPass(grouped, world, true);
    return [
        check('grouped-result', exact(grouped) && allPass(grouped, primary)),
        check('broken-request', detects(primary)),
        check('node-id', exact(ids) && allPass(ids, primary) && allPass(ids, primary, true)),
        check(
            'transfer',
            exact(grouped) &&
                allPass(grouped, transfer) &&
                detects(transfer) &&
                exact(ids) &&
                allPass(ids, transfer) &&
                allPass(ids, transfer, true),
        ),
        check(
            'evidence',
            answer.before === 0 && answer.after === 2 && answer.withoutTrace === null,
        ),
    ];
}

export function grade(caseId, answer, {seed = 1, lookups = []} = {}) {
    const evaluate = {
        settings: () => gradeSettings(answer, seed),
        url: () => gradeUrl(answer, seed),
        quality: () => gradeQuality(answer, lookups),
        requests: () => gradeRequests(answer, seed),
    };
    const schema = answerSchemas[caseId];
    const checks =
        Object.hasOwn(answerSchemas, caseId) && matchesSchema(schema, answer)
            ? evaluate[caseId]()
            : [check('schema', false)];
    return {passed: checks.every(({passed}) => passed), checks};
}

export function requestRuleDecision(rounds, repeats) {
    const complete =
        repeats >= 3 &&
        Object.keys(answerSchemas).every(
            (caseId) =>
                new Set(rounds.filter((r) => r.caseId === caseId).map((r) => r.seed)).size ===
                repeats,
        ) &&
        rounds.length === repeats * Object.keys(answerSchemas).length &&
        rounds.every((r) =>
            [r.base, r.head, r.proposal].every((arm) => typeof arm?.passed === 'boolean'),
        );
    const improvedPairs = rounds.filter(
        (r) =>
            r.caseId === 'requests' &&
            r.head?.passed === false &&
            r.head.checks?.some(
                ({id, passed}) => !passed && ['grouped-result', 'broken-request'].includes(id),
            ) &&
            r.proposal?.passed === true,
    ).length;
    return {
        adopt:
            complete &&
            improvedPairs >= Math.ceil((repeats * 2) / 3) &&
            rounds.every((r) => r.proposal.passed),
        improvedPairs,
    };
}
