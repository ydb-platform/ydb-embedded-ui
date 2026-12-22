import {skipToken} from '@reduxjs/toolkit/query';

import {useClusterWithProxy} from '../../../../store/reducers/cluster/cluster';
import {getSchemaScopeKey} from '../../../../store/reducers/schema/schema';
import {tableSchemaDataApi} from '../../../../store/reducers/tableSchemaData';
import {EPathType} from '../../../../types/api/schema';
import {uiFactory} from '../../../../uiFactory/uiFactory';
import {transformPath} from '../../ObjectSummary/transformPath';
import {useDocumentTableDatabase} from '../../utils/useDocumentTableSchema';

import type {DocumentPreviewProps, PreviewContainerProps, PreviewDescriptionState} from './types';

export function useDocumentPreview({
    database,
    databaseFullPath,
    path: selectedPath,
    type,
}: PreviewContainerProps): {
    documentPreview?: DocumentPreviewProps;
    descriptionState?: PreviewDescriptionState;
} {
    const useMetaProxy = useClusterWithProxy();
    const enabled = Boolean(uiFactory.documentTables?.getPreview);
    const scope = {database, databaseFullPath, useMetaProxy};
    const {getTableContext, mayHaveDocumentTables, databaseError, databaseLoading} =
        useDocumentTableDatabase(scope, enabled);
    const rowTable = type === EPathType.EPathTypeTable;
    const requireTableDetails = mayHaveDocumentTables !== false;
    const {currentData, error, isError, isFetching} = tableSchemaDataApi.useGetTableSchemaDataQuery(
        enabled && rowTable
            ? {
                  ...scope,
                  scopeKey: getSchemaScopeKey(scope),
                  path: selectedPath,
                  type,
                  requireTableDetails,
              }
            : skipToken,
    );

    if (!enabled || !rowTable) {
        return {};
    }
    if (requireTableDetails && (isFetching || isError || !currentData)) {
        return {descriptionState: {loading: isFetching, error}};
    }
    if (currentData?.isDocumentTable) {
        const path = currentData.path || selectedPath;
        return {
            documentPreview: {
                context: getTableContext(path),
                path: transformPath(path, databaseFullPath),
                error: databaseError ?? error,
                loading: databaseLoading,
            },
        };
    }

    return {};
}
