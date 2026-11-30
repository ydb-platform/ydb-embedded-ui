import React from 'react';

import type {TableColumnSetupItem, TableColumnSetupProps} from '@gravity-ui/uikit';

import {useSetting} from './useSetting';

type OrderedColumn = {id: string; selected?: boolean};

function parseSavedColumn(saved: unknown): OrderedColumn | undefined {
    if (typeof saved === 'string') {
        return {id: saved, selected: true};
    }
    if (saved && typeof saved === 'object' && 'id' in saved && typeof saved.id === 'string') {
        const selected = 'selected' in saved ? Boolean(saved.selected) : false;
        return {id: saved.id, selected};
    }
    return undefined;
}

export function mergeColumnsPreservingHiddenPositions<T extends {id: string}>(
    visibleColumns: T[],
    allColumns: T[],
    hiddenColumnIds: readonly string[],
): T[] {
    const hiddenColumnIdSet = new Set(hiddenColumnIds);
    const visibleColumnIdSet = new Set(visibleColumns.map(({id}) => id));
    const mergedColumns = [...visibleColumns];
    let visibleColumnsBefore = 0;
    let insertedHiddenColumns = 0;

    for (const column of allColumns) {
        if (hiddenColumnIdSet.has(column.id)) {
            const insertionIndex = Math.min(
                visibleColumnsBefore + insertedHiddenColumns,
                mergedColumns.length,
            );
            mergedColumns.splice(insertionIndex, 0, column);
            insertedHiddenColumns += 1;
        } else if (visibleColumnIdSet.has(column.id)) {
            visibleColumnsBefore += 1;
        }
    }

    return mergedColumns;
}

/**
 * Moves the selection from saved columns to their replacements.
 * A column is replaced only when it is selected and its replacement is not, and it is
 * deselected afterwards, so the replacement happens once and the user can hide the new column.
 * Returns undefined when there is nothing to replace.
 */
export function replaceSavedSelectedColumns(
    savedColumns: unknown,
    replacements: Readonly<Record<string, string>>,
): unknown[] | undefined {
    if (!Array.isArray(savedColumns)) {
        return undefined;
    }

    const parsedColumns = savedColumns
        .map(parseSavedColumn)
        .filter((c): c is OrderedColumn => c !== undefined);
    const selectedIds = new Set(parsedColumns.filter((c) => c.selected).map(({id}) => id));
    const pending = new Map(
        Object.entries(replacements).filter(
            ([from, to]) => selectedIds.has(from) && !selectedIds.has(to),
        ),
    );

    if (!pending.size) {
        return undefined;
    }

    // The legacy string format lists only selected columns, keep it as is
    if (savedColumns.every((column) => typeof column === 'string')) {
        return savedColumns.map((id) => pending.get(id) ?? id);
    }

    const replacementIds = new Set(pending.values());

    return parsedColumns
        .filter(({id}) => !replacementIds.has(id))
        .flatMap((column) => {
            const replacementId = pending.get(column.id);

            return replacementId
                ? [
                      {id: column.id, selected: false},
                      {id: replacementId, selected: true},
                  ]
                : [column];
        });
}

export function useSavedSelectedColumnsReplacement(
    storageKey: string,
    replacements: Readonly<Record<string, string>>,
    enabled: boolean,
) {
    const [savedColumns, setSavedColumns, isLoading] = useSetting<unknown[] | undefined>(
        storageKey,
    );

    React.useEffect(() => {
        // While the setting is loading from the server, the value may be a stale local one,
        // saving its replacement would overwrite the actual value
        if (!enabled || isLoading) {
            return;
        }

        const replacedColumns = replaceSavedSelectedColumns(savedColumns, replacements);

        if (replacedColumns) {
            setSavedColumns(replacedColumns);
        }
    }, [enabled, isLoading, replacements, savedColumns, setSavedColumns]);
}

export const useSelectedColumns = <T extends {name: string}>(
    columns: T[],
    storageKey: string,
    columnsTitles: Record<string, string>,
    defaultColumnsIds: string[],
    requiredColumnsIds?: string[],
    stickyColumnsIds: string[] | undefined = requiredColumnsIds,
) => {
    const [savedColumns, setSavedColumns] = useSetting<unknown[]>(storageKey, defaultColumnsIds);

    const normalizedSavedColumns = React.useMemo(() => {
        const rawValue = Array.isArray(savedColumns) ? savedColumns : defaultColumnsIds;
        return rawValue.map(parseSavedColumn).filter((c): c is OrderedColumn => c !== undefined);
    }, [defaultColumnsIds, savedColumns]);

    const orderedColumns = React.useMemo(() => {
        // Use saved columns order if user has customized it, otherwise use columns definition order
        const hasSavedOrder = savedColumns !== defaultColumnsIds && Array.isArray(savedColumns);

        if (hasSavedOrder) {
            // Preserve user's custom order from savedColumns
            const columnsMap = new Map(columns.map((col) => [col.name, col]));
            const result: OrderedColumn[] = [];
            const processedIds = new Set<string>();

            // First, add columns in saved order
            for (const savedCol of normalizedSavedColumns) {
                if (columnsMap.has(savedCol.id)) {
                    result.push(savedCol);
                    processedIds.add(savedCol.id);
                }
            }

            // Legacy string format lists only selected columns, so a missing column may be a hidden one
            const canDetectNewColumns = savedColumns.some((column) => typeof column !== 'string');

            columns.forEach((column, index) => {
                if (processedIds.has(column.name)) {
                    return;
                }
                processedIds.add(column.name);
                if (!canDetectNewColumns) {
                    // Append new columns that weren't in saved data (in columns definition order)
                    result.push({id: column.name, selected: false});
                    return;
                }
                // Place a new column after its closest predecessor from the columns definition
                let insertionIndex = 0;
                for (let i = index - 1; i >= 0; i--) {
                    const position = result.findIndex(({id}) => id === columns[i].name);
                    if (position !== -1) {
                        insertionIndex = position + 1;
                        break;
                    }
                }
                result.splice(insertionIndex, 0, {
                    id: column.name,
                    selected: defaultColumnsIds.includes(column.name),
                });
            });

            return result;
        }

        // No saved order - use columns definition order with saved selection state
        const savedColumnsMap = new Map(normalizedSavedColumns.map((col) => [col.id, col]));
        return columns.map((column) => {
            const savedCol = savedColumnsMap.get(column.name);
            return {
                id: column.name,
                selected: savedCol?.selected ?? false,
            };
        });
    }, [columns, normalizedSavedColumns, savedColumns, defaultColumnsIds]);

    const columnsToSelect = React.useMemo(() => {
        const preparedColumns = orderedColumns.reduce<
            (TableColumnSetupItem & {column: T; originalIndex: number})[]
        >((acc, {id, selected}, index) => {
            const isRequired = requiredColumnsIds?.includes(id);
            const isSticky = isRequired && stickyColumnsIds?.includes(id);
            const column = columns.find((c) => c.name === id);
            if (column) {
                acc.push({
                    id,
                    title: columnsTitles[id],
                    selected: Boolean(selected) || Boolean(isRequired),
                    required: isRequired,
                    sticky: isSticky ? 'start' : undefined,
                    column,
                    originalIndex: index,
                });
            }
            return acc;
        }, []);
        // Sticky columns should be first to properly render columns settings.
        // Preserve the original order for all other columns, including non-sticky required ones.
        const sorted = preparedColumns.toSorted((a, b) => {
            const aSticky = Number(Boolean(a.sticky));
            const bSticky = Number(Boolean(b.sticky));
            if (aSticky !== bSticky) {
                return bSticky - aSticky;
            }
            return a.originalIndex - b.originalIndex;
        });
        // Remove originalIndex from the public return value
        return sorted.map(({originalIndex: _, ...item}) => item);
    }, [columns, columnsTitles, requiredColumnsIds, stickyColumnsIds, orderedColumns]);

    const columnsToShow = React.useMemo(() => {
        return columnsToSelect.filter((c) => c.selected).map((c) => c.column);
    }, [columnsToSelect]);

    const setColumns: TableColumnSetupProps['onUpdate'] = React.useCallback(
        (value) => {
            const preparedColumns = value.map(({id, selected}) => ({id, selected}));

            if (savedColumns === defaultColumnsIds) {
                setSavedColumns(preparedColumns);
                return;
            }
            // Keep saved state of columns that are currently unavailable (conditional or extension columns).
            // IDs of columns removed from the code stay here on purpose: the hook cannot tell them
            // from temporarily unavailable ones, and they are ignored on render.
            const available = new Set(preparedColumns.map(({id}) => id));
            const unavailable = normalizedSavedColumns
                .filter(({id}) => !available.has(id))
                .map(({id}) => id);
            const columnsToSave = mergeColumnsPreservingHiddenPositions<OrderedColumn>(
                preparedColumns,
                normalizedSavedColumns,
                unavailable,
            );
            // The legacy string format lists only selected columns: a default column missing
            // from it was hidden by the user. If it is unavailable now, write that down, or it
            // will look like a new column when it comes back and will be shown.
            const isLegacyFormat =
                Array.isArray(savedColumns) && savedColumns.every((c) => typeof c === 'string');
            if (isLegacyFormat) {
                const known = new Set(columnsToSave.map(({id}) => id));
                for (const id of defaultColumnsIds) {
                    if (!known.has(id)) {
                        columnsToSave.push({id, selected: false});
                    }
                }
            }
            setSavedColumns(columnsToSave);
        },
        [defaultColumnsIds, normalizedSavedColumns, savedColumns, setSavedColumns],
    );

    // Get set of column IDs that are explicitly selected by user
    const selectedColumnIds = React.useMemo(() => {
        return new Set(normalizedSavedColumns.filter((col) => col.selected).map((col) => col.id));
    }, [normalizedSavedColumns]);

    return {
        columnsToShow,
        columnsToSelect,
        setColumns,
        selectedColumnIds,
    };
};
