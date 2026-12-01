import {DEFAULT_QUERY_SETTINGS} from '../../../../../utils/query';
import {getQuerySettingsMetricaParams} from '../getQuerySettingsMetricaParams';

test('only meaningful edits produce an event, with private strings omitted', () => {
    const initial = {...DEFAULT_QUERY_SETTINGS, outputChunkMaxSize: 1234, limitRows: 20};
    const emptyTimeout = {...initial, timeout: undefined};
    expect(
        getQuerySettingsMetricaParams(initial, emptyTimeout, true, initial.timeout),
    ).toBeUndefined();

    const applied = {
        ...emptyTimeout,
        outputChunkMaxSize: undefined,
        limitRows: undefined,
        pragmas: 'private SQL',
        resourcePool: 'private-pool',
    };
    const params = getQuerySettingsMetricaParams(initial, applied, true, initial.timeout);
    expect(params).toEqual({
        outputChunkMaxSizeChanged: true,
        limitRowsChanged: true,
        pragmasChanged: true,
        resourcePoolChanged: true,
        queryMode: initial.queryMode,
        transactionMode: initial.transactionMode,
        statisticsMode: initial.statisticsMode,
        tracingLevel: initial.tracingLevel,
        timeoutEnabled: false,
        timeoutSeconds: null,
        outputChunkMaxSize: null,
        limitRows: null,
        queryPrefixPresent: true,
        resourcePoolOverride: true,
    });
});
