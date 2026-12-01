import {renderHook} from '@testing-library/react';

import {NODES_COLUMNS_IDS} from '../../../../../components/nodesColumns/constants';
import {useStorageNodesSelectedColumns} from '../hooks';

jest.mock('../../../../../store/reducers/capabilities/hooks', () => ({
    useBlobStorageCapacityMetricsEnabled: jest.fn(),
    usePageBridgeModeEnabled: jest.fn(),
}));

jest.mock('../../../../../utils/hooks/useSetting', () => ({
    useSetting: jest.fn(),
}));

const {useBlobStorageCapacityMetricsEnabled, usePageBridgeModeEnabled} = jest.requireMock(
    '../../../../../store/reducers/capabilities/hooks',
);
const {useSetting} = jest.requireMock('../../../../../utils/hooks/useSetting');

if (!Array.prototype.toSorted) {
    // eslint-disable-next-line no-extend-native
    Object.defineProperty(Array.prototype, 'toSorted', {
        value<T>(this: T[], compareFn?: (a: T, b: T) => number) {
            return [...this].sort(compareFn);
        },
    });
}

describe('useStorageNodesSelectedColumns', () => {
    const setSavedColumns = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();

        usePageBridgeModeEnabled.mockReturnValue(false);
        useBlobStorageCapacityMetricsEnabled.mockReturnValue(false);
        useSetting.mockReturnValue([
            [
                {id: NODES_COLUMNS_IDS.NodeId, selected: true},
                {id: NODES_COLUMNS_IDS.PDisks, selected: true},
                {id: NODES_COLUMNS_IDS.DiskSpaceUsage, selected: true},
                {id: NODES_COLUMNS_IDS.PDiskUsage, selected: true},
                {id: NODES_COLUMNS_IDS.VDiskSlotUsage, selected: true},
                {id: NODES_COLUMNS_IDS.VDiskRawUsage, selected: true},
                {id: NODES_COLUMNS_IDS.CapacityAlert, selected: true},
            ],
            setSavedColumns,
        ]);
    });

    test.each(['all', 'missing'] as const)(
        'requires PDisks only in Expert mode without changing its saved position (%s)',
        (visibleEntities) => {
            useSetting.mockReturnValue([
                [
                    {id: NODES_COLUMNS_IDS.NodeId, selected: true},
                    {id: NODES_COLUMNS_IDS.Host, selected: true},
                    {id: NODES_COLUMNS_IDS.PDisks, selected: false},
                    {id: NODES_COLUMNS_IDS.Uptime, selected: true},
                    // Saved settings list every column, a missing default column is treated as new
                    {id: NODES_COLUMNS_IDS.CPU, selected: false},
                    {id: NODES_COLUMNS_IDS.RAM, selected: false},
                ],
                setSavedColumns,
            ]);
            const {result, rerender} = renderHook(
                ({expertMode}) =>
                    useStorageNodesSelectedColumns({
                        visibleEntities,
                        columnsSettings: {expertMode},
                    }),
                {initialProps: {expertMode: false}},
            );

            for (const expertMode of [false, true, false]) {
                rerender({expertMode});

                expect(
                    result.current.columnsToSelect.find(({id}) => id === NODES_COLUMNS_IDS.PDisks),
                ).toEqual(
                    expect.objectContaining({
                        selected: expertMode,
                        required: expertMode,
                        sticky: undefined,
                    }),
                );
                expect(
                    result.current.columnsToShow
                        .map(({name}) => name)
                        .filter((name) => name !== NODES_COLUMNS_IDS.Missing),
                ).toEqual(
                    expertMode
                        ? ['NodeId', 'Host', 'PDisks', 'Uptime']
                        : ['NodeId', 'Host', 'Uptime'],
                );

                if (visibleEntities === 'missing') {
                    expect(
                        result.current.columnsToSelect.find(
                            ({id}) => id === NODES_COLUMNS_IDS.Missing,
                        ),
                    ).toEqual(
                        expect.objectContaining({required: true, selected: true, sticky: 'start'}),
                    );
                }
            }
        },
    );

    test('shows Roles column only in Expert mode, hidden by default', () => {
        useSetting.mockImplementation((_key: string, defaultValue: unknown) => [
            defaultValue,
            setSavedColumns,
        ]);

        const {result, rerender} = renderHook(
            ({expertMode}) =>
                useStorageNodesSelectedColumns({
                    visibleEntities: 'all',
                    columnsSettings: {expertMode},
                }),
            {initialProps: {expertMode: false}},
        );

        expect(result.current.columnsToSelect.map(({id}) => id)).not.toContain(
            NODES_COLUMNS_IDS.Roles,
        );

        rerender({expertMode: true});

        expect(
            result.current.columnsToSelect.find(({id}) => id === NODES_COLUMNS_IDS.Roles),
        ).toEqual(expect.objectContaining({selected: false}));
        expect(result.current.columnsToShow.map(({name}) => name)).not.toContain(
            NODES_COLUMNS_IDS.Roles,
        );
    });

    test('preserves Roles selection when saving columns outside Expert mode', () => {
        useSetting.mockReturnValue([
            [
                {id: NODES_COLUMNS_IDS.NodeId, selected: true},
                {id: NODES_COLUMNS_IDS.Roles, selected: true},
                {id: NODES_COLUMNS_IDS.PDisks, selected: true},
            ],
            setSavedColumns,
        ]);

        const {result} = renderHook(() =>
            useStorageNodesSelectedColumns({
                visibleEntities: 'all',
                columnsSettings: {expertMode: false},
            }),
        );

        expect(result.current.columnsToShow.map(({name}) => name)).not.toContain(
            NODES_COLUMNS_IDS.Roles,
        );

        result.current.setColumns(result.current.columnsToSelect);

        const savedColumns = setSavedColumns.mock.calls[0][0] as Array<{
            id: string;
            selected: boolean;
        }>;
        const trackedIds: string[] = [
            NODES_COLUMNS_IDS.NodeId,
            NODES_COLUMNS_IDS.Roles,
            NODES_COLUMNS_IDS.PDisks,
        ];

        expect(savedColumns.filter(({id}) => trackedIds.includes(id))).toEqual([
            {id: NODES_COLUMNS_IDS.NodeId, selected: true},
            {id: NODES_COLUMNS_IDS.Roles, selected: true},
            {id: NODES_COLUMNS_IDS.PDisks, selected: true},
        ]);
    });

    test('replaces legacy disk usage with explicit capacity columns when enabled', () => {
        useBlobStorageCapacityMetricsEnabled.mockReturnValue(true);

        const {result} = renderHook(() => useStorageNodesSelectedColumns({visibleEntities: 'all'}));
        const selectableColumnIds = result.current.columnsToSelect.map(({id}) => id);

        expect(selectableColumnIds).not.toContain(NODES_COLUMNS_IDS.DiskSpaceUsage);
        expect(selectableColumnIds).toEqual(
            expect.arrayContaining([
                NODES_COLUMNS_IDS.PDiskUsage,
                NODES_COLUMNS_IDS.VDiskSlotUsage,
                NODES_COLUMNS_IDS.VDiskRawUsage,
                NODES_COLUMNS_IDS.CapacityAlert,
            ]),
        );
        expect(result.current.columnsToShow.map(({name}) => name)).toContain(
            NODES_COLUMNS_IDS.VDiskRawUsage,
        );
    });

    test('keeps legacy disk usage and hides explicit capacity columns when disabled', () => {
        const {result} = renderHook(() => useStorageNodesSelectedColumns({visibleEntities: 'all'}));
        const selectableColumnIds = result.current.columnsToSelect.map(({id}) => id);

        expect(selectableColumnIds).toContain(NODES_COLUMNS_IDS.DiskSpaceUsage);
        for (const capacityColumnId of [
            NODES_COLUMNS_IDS.PDiskUsage,
            NODES_COLUMNS_IDS.VDiskSlotUsage,
            NODES_COLUMNS_IDS.VDiskRawUsage,
            NODES_COLUMNS_IDS.CapacityAlert,
        ]) {
            expect(selectableColumnIds).not.toContain(capacityColumnId);
        }
        expect(result.current.columnsToShow.map(({name}) => name)).toContain(
            NODES_COLUMNS_IDS.DiskSpaceUsage,
        );
    });

    test('preserves hidden legacy selection when saving enabled capacity columns', () => {
        useBlobStorageCapacityMetricsEnabled.mockReturnValue(true);
        useSetting.mockReturnValue([
            [
                {id: NODES_COLUMNS_IDS.NodeId, selected: true},
                {id: NODES_COLUMNS_IDS.DiskSpaceUsage, selected: true},
                {id: NODES_COLUMNS_IDS.PDisks, selected: true},
                {id: NODES_COLUMNS_IDS.PDiskUsage, selected: true},
            ],
            setSavedColumns,
        ]);

        const {result} = renderHook(() => useStorageNodesSelectedColumns({visibleEntities: 'all'}));

        result.current.setColumns(result.current.columnsToSelect);

        const trackedIds: string[] = [
            NODES_COLUMNS_IDS.NodeId,
            NODES_COLUMNS_IDS.DiskSpaceUsage,
            NODES_COLUMNS_IDS.PDisks,
            NODES_COLUMNS_IDS.PDiskUsage,
        ];
        const savedColumns = setSavedColumns.mock.calls[0][0] as Array<{
            id: string;
            selected: boolean;
        }>;

        expect(savedColumns.filter(({id}) => trackedIds.includes(id))).toEqual([
            {id: NODES_COLUMNS_IDS.NodeId, selected: true},
            {id: NODES_COLUMNS_IDS.DiskSpaceUsage, selected: true},
            {id: NODES_COLUMNS_IDS.PDisks, selected: true},
            {id: NODES_COLUMNS_IDS.PDiskUsage, selected: true},
        ]);
    });

    test('preserves hidden capacity selections when saving legacy columns', () => {
        useSetting.mockReturnValue([
            [
                {id: NODES_COLUMNS_IDS.NodeId, selected: true},
                {id: NODES_COLUMNS_IDS.PDiskUsage, selected: true},
                {id: NODES_COLUMNS_IDS.PDisks, selected: true},
                {id: NODES_COLUMNS_IDS.VDiskSlotUsage, selected: true},
                {id: NODES_COLUMNS_IDS.DiskSpaceUsage, selected: true},
                {id: NODES_COLUMNS_IDS.VDiskRawUsage, selected: true},
                {id: NODES_COLUMNS_IDS.CapacityAlert, selected: true},
            ],
            setSavedColumns,
        ]);

        const {result} = renderHook(() => useStorageNodesSelectedColumns({visibleEntities: 'all'}));

        result.current.setColumns(result.current.columnsToSelect);

        const trackedIds: string[] = [
            NODES_COLUMNS_IDS.NodeId,
            NODES_COLUMNS_IDS.PDiskUsage,
            NODES_COLUMNS_IDS.PDisks,
            NODES_COLUMNS_IDS.VDiskSlotUsage,
            NODES_COLUMNS_IDS.DiskSpaceUsage,
            NODES_COLUMNS_IDS.VDiskRawUsage,
            NODES_COLUMNS_IDS.CapacityAlert,
        ];
        const savedColumns = setSavedColumns.mock.calls[0][0] as Array<{
            id: string;
            selected: boolean;
        }>;

        expect(savedColumns.filter(({id}) => trackedIds.includes(id))).toEqual([
            {id: NODES_COLUMNS_IDS.NodeId, selected: true},
            {id: NODES_COLUMNS_IDS.PDiskUsage, selected: true},
            {id: NODES_COLUMNS_IDS.PDisks, selected: true},
            {id: NODES_COLUMNS_IDS.VDiskSlotUsage, selected: true},
            {id: NODES_COLUMNS_IDS.DiskSpaceUsage, selected: true},
            {id: NODES_COLUMNS_IDS.VDiskRawUsage, selected: true},
            {id: NODES_COLUMNS_IDS.CapacityAlert, selected: true},
        ]);
    });
});
