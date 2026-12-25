import React from 'react';

import type {YDBDefinitionListItem} from '../../../../../components/YDBDefinitionList/YDBDefinitionList';
import {YDBDefinitionList} from '../../../../../components/YDBDefinitionList/YDBDefinitionList';
import type {EPathType, TEvDescribeSchemeResult} from '../../../../../types/api/schema';
import {cn} from '../../../../../utils/cn';
import {useUserPermissions} from '../../../../../utils/hooks/useWhoami';
import {getDocumentTableTypeLabel} from '../../../utils';

import {prepareSchemaObjectInfoItems} from './prepareSchemaObjectInfo';

import './SchemaObjectInfo.scss';

const b = cn('ydb-schema-object-info');

// Matches the label width of the stats blocks rendered below the properties
const COLUMN_NAME_WIDTH = 180;

export interface SchemaObjectInfoProps {
    data?: TEvDescribeSchemeResult;
    fallbackType?: EPathType;
    typeLabel?: string;
    path: string;
    itemsAfterType?: YDBDefinitionListItem[];
    additionalItems?: YDBDefinitionListItem[];
    /** Type-specific properties rendered as a separate column to the right of the common ones */
    secondaryItems?: YDBDefinitionListItem[];
    createdContent?: YDBDefinitionListItem['content'];
}

export function SchemaObjectInfo({
    data,
    fallbackType,
    typeLabel = getDocumentTableTypeLabel(data?.PathDescription),
    path,
    itemsAfterType,
    additionalItems,
    secondaryItems,
    createdContent,
}: SchemaObjectInfoProps) {
    const showAdministrativeFields = useUserPermissions()?.IsAdministrationAllowed === true;
    const items = React.useMemo(
        () =>
            prepareSchemaObjectInfoItems({
                data,
                fallbackType,
                typeLabel,
                path,
                itemsAfterType,
                additionalItems,
                showAdministrativeFields,
                createdContent,
            }),
        [
            additionalItems,
            createdContent,
            data,
            fallbackType,
            typeLabel,
            itemsAfterType,
            path,
            showAdministrativeFields,
        ],
    );

    const hasColumns = Boolean(secondaryItems?.length);
    // Columns have a fixed width, so long values such as Full Path are truncated instead of wrapped
    const columnItems = React.useMemo(
        () =>
            hasColumns
                ? items.map((item) =>
                      typeof item.content === 'string'
                          ? {
                                ...item,
                                content: (
                                    <span className={b('truncated')} title={item.content}>
                                        {item.content}
                                    </span>
                                ),
                            }
                          : item,
                  )
                : items,
        [hasColumns, items],
    );

    if (!secondaryItems?.length) {
        return (
            <YDBDefinitionList
                items={items}
                responsive
                className={b('list')}
                wrapperClassName={b()}
                dataQa="schema-object-info"
            />
        );
    }

    return (
        <div className={b('columns')}>
            <YDBDefinitionList
                items={columnItems}
                nameMaxWidth={COLUMN_NAME_WIDTH}
                className={b('list')}
                wrapperClassName={b(null, b('column'))}
                dataQa="schema-object-info"
            />
            <YDBDefinitionList
                items={secondaryItems}
                nameMaxWidth={COLUMN_NAME_WIDTH}
                className={b('list')}
                wrapperClassName={b(null, b('column', {secondary: true}))}
                dataQa="schema-object-info-secondary"
            />
        </div>
    );
}
