import React from 'react';

import type {Column} from '@gravity-ui/react-data-table';
import {ThemeProvider} from '@gravity-ui/uikit';
import {render, screen} from '@testing-library/react';

import type {PreparedTenant} from '../../../store/reducers/tenants/types';
import {EMPTY_DATA_PLACEHOLDER} from '../../../utils/constants';
import {formatNumber, formatStorageValuesToGb} from '../../../utils/dataFormatters/dataFormatters';
import {DATABASES_COLUMNS_IDS as ids} from '../constants';
import {
    getMyDatabasesColumns,
    getTotalsRow,
    groupResourceColumns,
    ungroupResourceColumns,
} from '../resourceColumns';
import type {DatabaseRow} from '../types';

function database(fields: Partial<DatabaseRow>): DatabaseRow {
    const tenant: PreparedTenant = {
        controlPlaneName: '',
        sharedTenantName: undefined,
        sharedNodeIds: undefined,
        cpu: undefined,
        memory: undefined,
        storage: undefined,
        nodesCount: 0,
        groupsCount: 0,
    };
    return {...tenant, ...fields};
}

describe('getTotalsRow', () => {
    test('does not count databases without their own compute as unknown', () => {
        const {totals} = getTotalsRow([
            database({allocated: {cores: 4}}),
            database({allocated: {cores: 6}}),
            database({allocated: null}),
        ]);
        expect(totals?.[ids.AllocatedCPU]).toBe('10');
    });

    test('sums known resource values from Viewer-backed rows in the presence of transitions', () => {
        const {totals} = getTotalsRow([
            database({allocated: {cores: 4}, NodeIds: [1, 2], StorageGroups: '3'}),
            database({isControlPlaneOnly: true, transitionStatus: 'PROVISIONING'}),
        ]);
        expect(totals).toMatchObject({
            [ids.AllocatedCPU]: '4',
            [ids.NodesCount]: '2',
            [ids.GroupsCount]: '3',
        });
    });

    test('marks the sum as partial only when an allocation is unknown', () => {
        const {totals} = getTotalsRow([
            database({allocated: {cores: 4}}),
            database({allocated: null}),
            database({}),
            database({isControlPlaneOnly: true, transitionStatus: 'DELETING'}),
        ]);
        const total = totals?.[ids.AllocatedCPU];
        render(<ThemeProvider>{total}</ThemeProvider>);

        expect(screen.getByText('≥ 4')).toBeInTheDocument();
        // The database without its own compute is not one of the two
        expect(React.isValidElement<{content: string}>(total) && total.props.content).toBe(
            'Sum for 1 of 2 databases. The remaining values are unknown.',
        );
    });

    test('shows the placeholder when no database has an allocation', () => {
        const {totals} = getTotalsRow([database({allocated: null}), database({})]);
        expect(totals?.[ids.AllocatedCPU]).toBe('—');
    });
});

describe('column groups in the columns settings', () => {
    const item = (id: string, selected: boolean) => ({
        id,
        title: id,
        selected,
        column: {name: id} as Column<DatabaseRow>,
    });
    const items = [
        item(ids.Name, true),
        item(ids.State, true),
        item(ids.AllocatedCPU, true),
        item(ids.AllocatedMemory, false),
        item(ids.CPU, true),
        item(ids.NodesCount, false),
        item(ids.GroupsCount, false),
    ];

    test('shows one settings item per group at the place of its first column', () => {
        const layout = groupResourceColumns(items);
        expect(layout.items.map(({id, selected}) => [id, selected])).toEqual([
            [ids.Name, true],
            [ids.State, true],
            ['allocatedPhysicalResources', true],
            [ids.CPU, true],
            ['ydbLogicalResources', false],
        ]);
        expect(
            layout.columns.map(({name, sub}) => [name, sub?.map((column) => column.name)]),
        ).toEqual([
            [ids.Name, undefined],
            [ids.State, undefined],
            ['allocatedPhysicalResources', [ids.AllocatedCPU]],
            [ids.CPU, undefined],
        ]);
    });

    test('moves and toggles the columns of a group together', () => {
        const {items: setupItems} = groupResourceColumns(items);
        const [name, state, allocated, cpu, logical] = setupItems;
        const updated = [name, {...logical, selected: true}, state, cpu, allocated];
        expect(
            ungroupResourceColumns(updated, items).map(({id, selected}) => [id, selected]),
        ).toEqual([
            [ids.Name, true],
            [ids.NodesCount, true],
            [ids.GroupsCount, true],
            [ids.State, true],
            [ids.CPU, true],
            [ids.AllocatedCPU, true],
            [ids.AllocatedMemory, true],
        ]);
    });
});

describe('getMyDatabasesColumns', () => {
    const clusterTableColumns = [
        ids.Name,
        ids.Type,
        ids.State,
        ids.BridgeMode,
        ids.BridgeSyncStatus,
        ids.CPU,
        ids.Memory,
        ids.Storage,
        ids.Network,
        ids.NodesCount,
        ids.GroupsCount,
    ].map((name): Column<DatabaseRow> => ({name, render: () => name}));
    const names = (withAllocatedResources: boolean) =>
        getMyDatabasesColumns(clusterTableColumns, {withAllocatedResources}).map(({name}) => name);

    test('puts column groups after the state and drops the storage column', () => {
        const withoutAllocated: string[] = [
            ids.Name,
            ids.Type,
            ids.State,
            ids.NodesCount,
            ids.GroupsCount,
            ids.BridgeMode,
            ids.BridgeSyncStatus,
            ids.CPU,
            ids.Memory,
            ids.Network,
        ];
        // Allocated resources need presets: without them there are no such columns
        expect(names(false)).toEqual(withoutAllocated);
        expect(names(true)).toEqual(
            withoutAllocated.toSpliced(3, 0, ids.AllocatedCPU, ids.AllocatedMemory),
        );
    });

    test.each([
        {
            name: ids.AllocatedCPU,
            field: 'cores',
            otherField: 'memoryBytes',
            positiveKey: 4,
            format: formatNumber,
        },
        {
            name: ids.AllocatedMemory,
            field: 'memoryBytes',
            otherField: 'cores',
            positiveKey: 2 ** 30,
            format: formatStorageValuesToGb,
        },
    ] as const)(
        'sorts and renders missing and zero values in $name',
        ({name, field, otherField, positiveKey, format}) => {
            const column = getMyDatabasesColumns(clusterTableColumns, {
                withAllocatedResources: true,
            }).find((candidate) => candidate.name === name);
            const unknown = database({allocated: {[otherField]: 0}});
            const zero = database({allocated: {[field]: 0}});
            const positive = database({allocated: {[field]: positiveKey}});
            const sortAccessor = column?.sortAccessor;

            expect(
                typeof sortAccessor === 'function' &&
                    [unknown, zero, positive].map((row) => sortAccessor(row)),
            ).toEqual([0, 0, positiveKey]);

            const renderCell = (row: DatabaseRow) => column?.render?.({row, index: 0});
            expect(renderCell(unknown)).toBe(EMPTY_DATA_PLACEHOLDER);
            expect(renderCell(zero)).toEqual(format(0));
        },
    );
});
