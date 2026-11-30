import type {QuerySettings} from '../../../../types/store/query';
import {RESOURCE_POOL_NO_OVERRIDE_VALUE} from '../../../../utils/query';

import {getQuerySettingsChanges} from './getQuerySettingsChanges';

export function getQuerySettingsMetricaParams(
    initial: QuerySettings,
    draft: QuerySettings,
    streamingEnabled: boolean,
    automaticTimeout: QuerySettings['timeout'],
) {
    const {applied, changed} = getQuerySettingsChanges(
        initial,
        draft,
        streamingEnabled,
        automaticTimeout,
    );
    if (!changed.length) {
        return undefined;
    }

    // Prefix text and user-defined pool names must not be sent to analytics.
    return {
        ...Object.fromEntries(changed.map((key) => [`${key}Changed`, true])),
        queryMode: applied.queryMode,
        transactionMode: applied.transactionMode,
        statisticsMode: applied.statisticsMode,
        tracingLevel: applied.tracingLevel,
        timeoutEnabled: applied.timeout !== null,
        timeoutSeconds: applied.timeout ?? null,
        limitRows: applied.limitRows ?? null,
        outputChunkMaxSize: applied.outputChunkMaxSize ?? null,
        queryPrefixPresent: Boolean(applied.pragmas.trim()),
        resourcePoolOverride: Boolean(
            applied.resourcePool && applied.resourcePool !== RESOURCE_POOL_NO_OVERRIDE_VALUE,
        ),
    };
}
