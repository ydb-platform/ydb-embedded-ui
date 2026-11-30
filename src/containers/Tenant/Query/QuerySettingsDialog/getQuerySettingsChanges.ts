import type {QuerySettings} from '../../../../types/store/query';
import {getEffectiveQueryTimeout} from '../../../../utils/query';

const settingKeys = [
    'queryMode',
    'transactionMode',
    'statisticsMode',
    'tracingLevel',
    'timeout',
    'limitRows',
    'outputChunkMaxSize',
    'pragmas',
    'resourcePool',
] as const;

export function getQuerySettingsChanges(
    initial: QuerySettings,
    draft: QuerySettings,
    streamingEnabled: boolean,
    automaticTimeout: QuerySettings['timeout'],
) {
    const applied = {...draft, timeout: getEffectiveQueryTimeout(draft, streamingEnabled)};
    const timeoutChanged =
        applied.timeout !== automaticTimeout &&
        (applied.queryMode !== initial.queryMode || applied.timeout !== initial.timeout);
    const changed = settingKeys.filter((key) =>
        key === 'timeout' ? timeoutChanged : initial[key] !== applied[key],
    );
    return {applied, changed};
}
