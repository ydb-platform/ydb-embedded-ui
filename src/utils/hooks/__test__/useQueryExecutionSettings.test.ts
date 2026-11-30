import {renderHook} from '@testing-library/react';

import {useSnapshotReadWriteAvailable} from '../../../store/reducers/capabilities/hooks';
import * as useSettingModule from '../../../store/reducers/settings/useSetting';
import type {QuerySettings} from '../../../types/store/query';
import {
    DEFAULT_QUERY_SETTINGS,
    QUERY_MODES,
    RESOURCE_POOL_NO_OVERRIDE_VALUE,
    STATISTICS_MODES,
    TRACING_LEVELS,
    TRANSACTION_MODES,
} from '../../query';
import {useQueryExecutionSettings} from '../useQueryExecutionSettings';

jest.mock('../../../store/reducers/capabilities/hooks', () => ({
    useTracingLevelOptionAvailable: jest.fn(() => true),
    useSnapshotReadWriteAvailable: jest.fn(() => true),
}));

const mockUseSnapshotReadWriteAvailable = jest.mocked(useSnapshotReadWriteAvailable);

jest.mock('../useQueryStreamingSetting', () => ({
    useQueryStreamingSetting: jest.fn(() => [false]),
}));

jest.mock('../../../store/reducers/settings/useSetting');

function createSettings(overrides: Partial<QuerySettings> = {}): QuerySettings {
    return {
        queryMode: QUERY_MODES.query,
        timeout: 60000,
        limitRows: 1000,
        statisticsMode: STATISTICS_MODES.none,
        transactionMode: TRANSACTION_MODES.serializable,
        tracingLevel: TRACING_LEVELS.off,
        pragmas: 'PRAGMA OrderedColumns;',
        resourcePool: RESOURCE_POOL_NO_OVERRIDE_VALUE,
        ...overrides,
    };
}

describe('useQueryExecutionSettings', () => {
    let mockSetSettings: jest.Mock;
    let mockUseSetting: jest.SpyInstance;

    beforeEach(() => {
        mockSetSettings = jest.fn();
        mockUseSetting = jest.spyOn(useSettingModule, 'useSetting');
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('falls back for execution but preserves the saved mode when updating the resource pool', () => {
        mockUseSnapshotReadWriteAvailable.mockReturnValue(false);
        const storageSettings = createSettings({
            transactionMode: TRANSACTION_MODES.snapshotrw,
        });
        mockUseSetting.mockReturnValue({value: storageSettings, saveValue: mockSetSettings});

        const {result} = renderHook(() => useQueryExecutionSettings());

        expect(result.current[0].transactionMode).toBe(DEFAULT_QUERY_SETTINGS.transactionMode);
        result.current[1]({resourcePool: 'batch'});
        expect(mockSetSettings).toHaveBeenCalledWith({...storageSettings, resourcePool: 'batch'});
    });

    test('keeps snapshot read-write when the capability is available', () => {
        mockUseSnapshotReadWriteAvailable.mockReturnValue(true);
        const storageSettings = createSettings({
            transactionMode: TRANSACTION_MODES.snapshotrw,
        });
        mockUseSetting.mockReturnValue({value: storageSettings, saveValue: mockSetSettings});

        const {result} = renderHook(() => useQueryExecutionSettings());

        expect(result.current[0].transactionMode).toBe(TRANSACTION_MODES.snapshotrw);
    });

    test('waits for a confirmed profile before saving an automatic pool reset', () => {
        const storageSettings = createSettings({resourcePool: 'retired'});
        mockUseSetting.mockReturnValue({
            value: storageSettings,
            saveValue: mockSetSettings,
            readBeforeWrite: jest.fn(),
        });
        const {result, rerender} = renderHook(() => useQueryExecutionSettings());
        const changes = {resourcePool: RESOURCE_POOL_NO_OVERRIDE_VALUE};

        expect(result.current[2]).toBe(false);
        result.current[1](changes);
        expect(mockSetSettings).not.toHaveBeenCalled();

        mockUseSetting.mockReturnValue({value: storageSettings, saveValue: mockSetSettings});
        rerender();
        expect(result.current[2]).toBe(true);
        result.current[1](changes);
        expect(mockSetSettings).toHaveBeenCalledWith({...storageSettings, ...changes});
    });
});
