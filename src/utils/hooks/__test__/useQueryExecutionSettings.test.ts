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

test('a pool reset waits for confirmation and preserves the saved transaction mode across viewers', () => {
    const saveValue = jest.fn(() => true);
    const value = {...savedSettings, resourcePool: 'retired'};
    const setting = {value, saveValue, isLoading: false};
    const capability = jest.mocked(useSnapshotReadWriteAvailable);
    capability.mockReturnValue(false);
    mockUseSetting.mockReturnValue({...setting, readBeforeWrite: jest.fn()});
    const {result, rerender} = renderHook(() => useQueryExecutionSettings());
    const changes = {resourcePool: RESOURCE_POOL_NO_OVERRIDE_VALUE};

    expect(result.current[0].transactionMode).toBe(DEFAULT_QUERY_SETTINGS.transactionMode);
    expect(result.current[2]).toBe(false);
    result.current[1](changes);
    expect(saveValue).not.toHaveBeenCalled();

    mockUseSetting.mockReturnValue(setting);
    rerender();
    expect(result.current[2]).toBe(true);
    result.current[1](changes);
    expect(saveValue).toHaveBeenCalledWith({...value, ...changes});

    capability.mockReturnValue(true);
    rerender();
    expect(result.current[0].transactionMode).toBe(TRANSACTION_MODES.snapshotrw);
});
