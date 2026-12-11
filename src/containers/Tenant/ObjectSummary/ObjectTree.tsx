import React from 'react';

import {Loader} from '../../../components/Loader';
import {useClusterWithProxy} from '../../../store/reducers/cluster/cluster';
import {useGetSchemaQuery} from '../../../store/reducers/schema/schema';
import {useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import {useTenantQueryParams} from '../useTenantQueryParams';

import {SchemaTree} from './SchemaTree/SchemaTree';
import i18n from './i18n';
import {b} from './shared';

interface ObjectTreeProps {
    database: string;
    databaseFullPath: string;
    path?: string;
}

function prepareSchemaRootName(name: string | undefined, fallback: string): string {
    if (name) {
        return name.startsWith('/') ? name : `/${name}`;
    }

    return fallback.startsWith('/') ? fallback : `/${fallback}`;
}

export function ObjectTree({database, path, databaseFullPath}: ObjectTreeProps) {
    const {scope} = useTenantBaseInfo(database);
    const [treeIdentity, setTreeIdentity] = React.useState({scope, path: databaseFullPath});

    if (
        treeIdentity.scope !== scope ||
        (databaseFullPath && treeIdentity.path !== databaseFullPath)
    ) {
        setTreeIdentity({scope, path: databaseFullPath});
    }

    const useMetaProxy = useClusterWithProxy();
    const {data: tenantData = {}, isLoading} = useGetSchemaQuery({
        path: databaseFullPath,
        databaseFullPath,
        database,
        useMetaProxy,
    });
    const pathData = tenantData.PathDescription?.Self;
    const showLoader = !pathData && isLoading;
    const {handleSchemaChange} = useTenantQueryParams();

    return (
        <div className={b('tree-wrapper')}>
            {showLoader ? (
                <Loader />
            ) : (
                <div className={b('tree-header')}>{i18n('title_navigation')}</div>
            )}
            <div className={b('tree')} hidden={showLoader}>
                <SchemaTree
                    key={JSON.stringify(treeIdentity)}
                    database={database}
                    databaseFullPath={databaseFullPath}
                    rootName={pathData && prepareSchemaRootName(pathData.Name, databaseFullPath)}
                    rootType={pathData?.PathType}
                    currentPath={path}
                    onActivePathUpdate={handleSchemaChange}
                />
            </div>
        </div>
    );
}
