import {DEFAULT_QUERY_SETTINGS, QUERY_MODES} from '../../../../../utils/query';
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

test('tracks a manual timeout when switching query types', () => {
    const initial = DEFAULT_QUERY_SETTINGS;
    const scan = {...initial, queryMode: QUERY_MODES.scan, timeout: undefined};
    const automatic = getQuerySettingsMetricaParams(initial, scan, true, undefined);
    expect(automatic).toMatchObject({queryModeChanged: true, timeoutSeconds: null});
    expect(automatic).not.toHaveProperty('timeoutChanged');

    const withTimeout = {...scan, timeout: 45};
    expect(getQuerySettingsMetricaParams(initial, withTimeout, true, undefined)).toMatchObject({
        queryModeChanged: true,
        timeoutChanged: true,
        timeoutSeconds: 45,
    });
    const restored = getQuerySettingsMetricaParams(withTimeout, initial, true, null);
    expect(restored).toMatchObject({queryModeChanged: true, timeoutSeconds: null});
    expect(restored).not.toHaveProperty('timeoutChanged');
});

test('reports only the limit edit when the saved Scan timeout is restored', () => {
    const initial = {...DEFAULT_QUERY_SETTINGS, queryMode: QUERY_MODES.scan, timeout: 30};
    const params = getQuerySettingsMetricaParams(
        initial,
        {...initial, limitRows: 50000},
        true,
        undefined,
    );
    expect(params).toMatchObject({limitRowsChanged: true, timeoutSeconds: 30});
    expect(params).not.toHaveProperty('timeoutChanged');
});
