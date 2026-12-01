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

type ColumnsReplacements = Readonly<Record<string, string | undefined>>;

/**
 * Selects the replacements of the selected columns and puts them right after the replaced ones.
 * A replacement that is selected itself stays where it is.
 */
export function replaceSelectedColumns<I extends {id: string; selected?: boolean}>(
    items: I[],
    replacements: ColumnsReplacements,
): I[] {
    let result = items;

    for (const [replacedId, replacementId] of Object.entries(replacements)) {
        const replaced = result.find(({id}) => id === replacedId);
        const replacement = result.find(({id}) => id === replacementId);

        if (!replaced?.selected || !replacement || replacement.selected) {
            continue;
        }

        result = result.filter((item) => item !== replacement);
        result.splice(result.indexOf(replaced) + 1, 0, {...replacement, selected: true});
    }

    return result;
}

/**
 * Deselects the replaced columns whose replacements the user has deselected,
 * otherwise the replacements would be shown again.
 */
export function deselectReplacedColumns<I extends {id: string; selected?: boolean}>(
    items: I[],
    replacements: ColumnsReplacements,
): I[] {
    return items.map((item) => {
        const replacementId = replacements[item.id];
        const replacement = replacementId ? items.find(({id}) => id === replacementId) : undefined;

        return item.selected && replacement && !replacement.selected
            ? {...item, selected: false}
            : item;
    });
}

/**
 * Shows a replacement column when it is selected itself or the column it replaces is selected.
 * The saved settings are only read here, they change when the user changes the columns.
 */
export function useSelectedColumnsReplacement<T extends {name: string}>(
    selectedColumns: ReturnType<typeof useSelectedColumns<T>>,
    replacements: ColumnsReplacements,
    enabled: boolean,
): ReturnType<typeof useSelectedColumns<T>> {
    const {setColumns: saveColumns} = selectedColumns;

    const setColumns: typeof saveColumns = React.useCallback(
        (value) => saveColumns(deselectReplacedColumns(value, replacements)),
        [replacements, saveColumns],
    );

    return React.useMemo(() => {
        if (!enabled) {
            return selectedColumns;
        }

        const columnsToSelect = replaceSelectedColumns(
            selectedColumns.columnsToSelect,
            replacements,
        );

        return {
            ...selectedColumns,
            columnsToSelect,
            columnsToShow: columnsToSelect.filter((c) => c.selected).map((c) => c.column),
            setColumns,
        };
    }, [enabled, replacements, selectedColumns, setColumns]);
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
