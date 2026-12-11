import {isNil} from 'lodash';

import type {ColumnType} from '../../../../types/api/query';
import type {
    EPathType,
    TColumnTableDescription,
    TEvDescribeSchemeResult,
    TExternalTableDescription,
    TFamilyDescription,
    TTableDescription,
} from '../../../../types/api/schema';
import {EColumnCodec} from '../../../../types/api/schema';
import type {DocumentTableSchema} from '../../../../uiFactory/types';
import {EMPTY_DATA_PLACEHOLDER} from '../../../../utils/constants';
import type {Nullable} from '../../../../utils/typecheckers';
import {DOCUMENT_KEY_COLUMN_INDEX, getOrderedDocumentAttributes} from '../../utils';
import {
    isColumnEntityType,
    isExternalTableType,
    isRowTableType,
    isSystemViewType,
} from '../../utils/schema';

import {PLAIN_COLUMN_CODEC} from './shared';
import type {SchemaData} from './types';

function formatColumnCodec(codec?: EColumnCodec, level?: number): string {
    if (!codec) {
        return EMPTY_DATA_PLACEHOLDER;
    }

    if (codec === EColumnCodec.ColumnCodecPlain) {
        return PLAIN_COLUMN_CODEC;
    }

    const formattedCodec = codec.replace('ColumnCodec', '').toLowerCase();

    if (!isNil(level)) {
        return `${formattedCodec} (${level})`;
    }

    return formattedCodec;
}

function prepareFamilies(data?: TTableDescription): Record<number, TFamilyDescription> {
    return (
        data?.PartitionConfig?.ColumnFamilies?.reduce<Record<number, TFamilyDescription>>(
            (acc, family) => {
                if (!isNil(family.Id)) {
                    return {
                        ...acc,
                        [family.Id]: family,
                    };
                }
                return acc;
            },
            {},
        ) ?? {}
    );
}

function prepareRowTableSchema(data: TTableDescription = {}): SchemaData[] {
    const families = prepareFamilies(data);

    const {Columns, KeyColumnNames} = data;

    const preparedColumns = Columns?.map((column) => {
        const {
            Id,
            Name,
            NotNull,
            Type,
            Family,
            FamilyName,
            DefaultFromSequence,
            DefaultFromLiteral,
        } = column;

        const keyColumnIndex =
            KeyColumnNames?.findIndex((keyColumnName) => keyColumnName === Name) ?? -1;

        const family = isNil(Family) ? undefined : families[Family];
        const familyName = family?.Name ?? FamilyName;
        const prefferedPoolKind = family?.StorageConfig?.Data?.PreferredPoolKind;
        const rawColumnCodec = family?.ColumnCodec;
        const columnCodec = formatColumnCodec(rawColumnCodec);

        return {
            id: Id,
            name: Name,
            keyColumnIndex,
            type: Type,
            notNull: NotNull,
            autoIncrement: Boolean(DefaultFromSequence),
            defaultValue:
                Object.values(DefaultFromLiteral?.value || {})[0] ?? EMPTY_DATA_PLACEHOLDER,
            familyName,
            prefferedPoolKind,
            columnCodec,
            rawColumnCodec,
        };
    });

    return preparedColumns ?? [];
}

function prepareExternalTableSchema(data: TExternalTableDescription = {}): SchemaData[] {
    const {Columns} = data;
    const preparedColumns = Columns?.map((column) => {
        const {Id, Name, Type, NotNull} = column;
        return {
            id: Id,
            name: Name,
            type: Type,
            notNull: NotNull,
        };
    });

    return preparedColumns || [];
}

function prepareColumnTableSchema(data: TColumnTableDescription = {}): SchemaData[] {
    const {Schema = {}, Sharding = {}} = data;
    const {Columns, KeyColumnNames} = Schema;
    const {HashSharding = {}} = Sharding;
    const {Columns: HashColumns = []} = HashSharding;

    const preparedColumns = Columns?.map((column) => {
        const {Id, Name, Type, NotNull, Serializer, DataAccessorConstructor, DictionaryEncoding} =
            column;
        const rawColumnCodec = Serializer?.ArrowCompression?.Codec;
        const compressionLevel = Serializer?.ArrowCompression?.Level;
        const accessorClassName =
            DataAccessorConstructor !== null &&
            typeof DataAccessorConstructor === 'object' &&
            'ClassName' in DataAccessorConstructor
                ? DataAccessorConstructor.ClassName
                : undefined;
        // Modern schemas use the accessor; older versions expose DictionaryEncoding.
        const dictionaryEncoding = Boolean(
            typeof accessorClassName === 'string' && accessorClassName
                ? accessorClassName === 'DICTIONARY'
                : DictionaryEncoding?.Enabled,
        );

        const keyColumnIndex =
            KeyColumnNames?.findIndex((keyColumnName) => keyColumnName === Name) ?? -1;

        const partitioningColumnIndex =
            HashColumns?.findIndex((hashColumnName) => hashColumnName === Name) ?? -1;

        return {
            id: Id,
            name: Name,
            keyColumnIndex,
            partitioningColumnIndex,
            type: Type,
            notNull: NotNull,
            columnCodec: formatColumnCodec(rawColumnCodec, compressionLevel),
            rawColumnCodec,
            columnCodecLevel: compressionLevel,
            dictionaryEncoding,
        };
    });

    const keyColumns = preparedColumns?.filter((column) => column.keyColumnIndex !== -1) || [];
    const otherColumns = preparedColumns?.filter((column) => column.keyColumnIndex === -1) || [];

    return [...keyColumns, ...otherColumns];
}

export function prepareSchemaData(
    type?: EPathType,
    schema?: Nullable<TEvDescribeSchemeResult>,
): SchemaData[] {
    const {Table, ColumnTableDescription, ExternalTableDescription} = schema?.PathDescription || {};

    if (isRowTableType(type) || isSystemViewType(type)) {
        return prepareRowTableSchema(Table);
    } else if (isColumnEntityType(type)) {
        return prepareColumnTableSchema(ColumnTableDescription);
    } else if (isExternalTableType(type)) {
        return prepareExternalTableSchema(ExternalTableDescription);
    }

    return [];
}

export function prepareDocumentTableSchema(schema?: DocumentTableSchema | null): SchemaData[] {
    return getOrderedDocumentAttributes(schema).map(({name, type, keyType}) => ({
        name,
        type: type || EMPTY_DATA_PLACEHOLDER,
        keyColumnIndex: keyType && DOCUMENT_KEY_COLUMN_INDEX[keyType],
    }));
}

export function prepareViewSchema(columns?: ColumnType[]): SchemaData[] {
    const preparedColumns = columns?.map((column) => {
        // View may have columns like Uint64? or Utf8?
        const type = column.type?.endsWith('?') ? column.type.slice(0, -1) : column.type;

        return {
            type,
            name: column.name,
        };
    });

    return preparedColumns || [];
}
