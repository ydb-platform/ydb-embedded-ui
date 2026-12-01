import {renderHook} from '@testing-library/react';

import {useSnapshotReadWriteAvailable} from '../../../store/reducers/capabilities/hooks';
import {useSetting} from '../../../store/reducers/settings/useSetting';
import {
    DEFAULT_QUERY_SETTINGS,
    RESOURCE_POOL_NO_OVERRIDE_VALUE,
    STATISTICS_MODES,
    TRANSACTION_MODES,
} from '../../query';
import {useQueryExecutionSettings} from '../useQueryExecutionSettings';

jest.mock('../../../store/reducers/capabilities/hooks', () => ({
    useTracingLevelOptionAvailable: jest.fn(() => true),
    useSnapshotReadWriteAvailable: jest.fn(() => true),
}));

jest.mock('../useQueryStreamingSetting', () => ({
    useQueryStreamingSetting: jest.fn(() => [false]),
}));

jest.mock('../../../store/reducers/settings/useSetting');

const savedSettings = {
    ...DEFAULT_QUERY_SETTINGS,
    timeout: 60000,
    limitRows: 1000,
    statisticsMode: STATISTICS_MODES.none,
    transactionMode: TRANSACTION_MODES.snapshotrw,
    pragmas: 'PRAGMA OrderedColumns;',
};
const mockUseSetting = jest.mocked(useSetting);

describe('useQueryExecutionSettings', () => {
    test('uses the supported transaction mode for execution and preserves the saved mode on a pool edit', () => {
        const saveValue = jest.fn(() => true);
        const capability = jest.mocked(useSnapshotReadWriteAvailable);
        capability.mockReturnValue(false);
        mockUseSetting.mockReturnValue({value: savedSettings, saveValue, isLoading: false});
        const {result, rerender} = renderHook(() => useQueryExecutionSettings());

        expect(result.current[0].transactionMode).toBe(DEFAULT_QUERY_SETTINGS.transactionMode);
        result.current[1]({resourcePool: 'batch'});
        expect(saveValue).toHaveBeenCalledWith({...savedSettings, resourcePool: 'batch'});

        capability.mockReturnValue(true);
        rerender();
        expect(result.current[0].transactionMode).toBe(TRANSACTION_MODES.snapshotrw);
    });

    test('waits for a confirmed profile before saving an automatic pool reset', () => {
        const saveValue = jest.fn(() => true);
        const value = {...savedSettings, resourcePool: 'retired'};
        const setting = {value, saveValue, isLoading: false};
        mockUseSetting.mockReturnValue({...setting, readBeforeWrite: jest.fn()});
        const {result, rerender} = renderHook(() => useQueryExecutionSettings());
        const changes = {resourcePool: RESOURCE_POOL_NO_OVERRIDE_VALUE};

        expect(result.current[2]).toBe(false);
        result.current[1](changes);
        expect(saveValue).not.toHaveBeenCalled();

        mockUseSetting.mockReturnValue(setting);
        rerender();
        expect(result.current[2]).toBe(true);
        result.current[1](changes);
        expect(saveValue).toHaveBeenCalledWith({...value, ...changes});
    });
});
