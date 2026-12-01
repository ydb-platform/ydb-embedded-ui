import React from 'react';

import type {ColumnWidthByName} from '@gravity-ui/react-data-table';

import {useTableResize} from '../../utils/hooks/useTableResize';
import {TableSkeleton} from '../TableSkeleton/TableSkeleton';

import type {PaginatedTableProps} from './PaginatedTable';
import {PaginatedTable} from './PaginatedTable';
import {b} from './shared';
import type {Column} from './types';

function updateColumnsWidth<T>(columns: Column<T>[], columnsWidthSetup: ColumnWidthByName) {
    return columns.map((column) => {
        const savedWidth = columnsWidthSetup[column.name] ?? undefined;
        if (column.resizeable === false || savedWidth === undefined) {
            return column;
        }

        return {
            ...column,
            width: Math.max(savedWidth, column.resizeMinWidth ?? savedWidth),
        };
    });
}

interface ResizeablePaginatedTableProps<T, F, M = unknown>
    extends Omit<PaginatedTableProps<T, F, M>, 'onColumnsResize'> {
    columnsWidthLSKey: string;
    containerClassName?: string;
}

export function ResizeablePaginatedTable<T, F, M = unknown>({
    columnsWidthLSKey,
    columns,
    containerClassName,
    ...props
}: ResizeablePaginatedTableProps<T, F, M>) {
    const [tableColumnsWidth, setTableColumnsWidth, isTableWidthLoading] =
        useTableResize(columnsWidthLSKey);

    const updatedColumns = React.useMemo(
        () => updateColumnsWidth(columns, tableColumnsWidth),
        [columns, tableColumnsWidth],
    );

    if (isTableWidthLoading) {
        return <TableSkeleton />;
    }

    return (
        <PaginatedTable
            columns={updatedColumns}
            onColumnsResize={setTableColumnsWidth}
            containerClassName={b('resizeable-table-container', containerClassName)}
            {...props}
        />
    );
}
