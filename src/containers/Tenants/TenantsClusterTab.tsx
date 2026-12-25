import React from 'react';

import {CirclePlus} from '@gravity-ui/icons';
import {Button, Icon} from '@gravity-ui/uikit';

import {ProblemFilter} from '../../components/ProblemFilter/ProblemFilter';
import {Search} from '../../components/Search';
import {useEmMetaAvailable} from '../../store/reducers/capabilities/hooks';
import {SETTING_KEYS} from '../../store/reducers/settings/constants';
import {filterTenantsByProblems, filterTenantsBySearch} from '../../store/reducers/tenants/filters';
import type {AdditionalTenantsProps} from '../../types/additionalProps';
import {uiFactory} from '../../uiFactory/uiFactory';
import {cn} from '../../utils/cn';
import {BRAND_BUTTON_CLASS} from '../../utils/constants';
import {useSetting} from '../../utils/hooks';
import {useClusterNameFromQuery} from '../../utils/hooks/useDatabaseFromQuery';
import {useDatabasesV2} from '../../utils/hooks/useDatabasesV2';
import {getIllustration} from '../../utils/illustrations';

import {DatabaseDrawerHealthcheck} from './DatabaseDrawerHealthcheck';
import {TenantsTable} from './TenantsTable';
import i18n from './i18n';
import {useDatabaseRows} from './useDatabaseRows';
import {useTenantsQueryParams} from './useTenantsQueryParams';

const b = cn('tenants');

interface TenantsTabProps {
    scrollContainerRef: React.RefObject<HTMLElement>;
    additionalTenantsProps?: AdditionalTenantsProps;
}

export function TenantsClusterTab({scrollContainerRef, additionalTenantsProps}: TenantsTabProps) {
    const clusterName = useClusterNameFromQuery();
    const isMetaDatabasesAvailable = useDatabasesV2();
    const [showDomainDatabase] = useSetting<boolean>(SETTING_KEYS.SHOW_DOMAIN_DATABASE);

    const {list, allTenants, domainRoot} = useDatabaseRows({
        clusterName,
        isMetaDatabasesAvailable,
        additionalTenantsProps,
        showDomainDatabase,
    });
    const {search, withProblems, handleSearchChange, handleWithProblemsChange} =
        useTenantsQueryParams();
    const filteredRows = React.useMemo(
        () =>
            filterTenantsBySearch(
                filterTenantsByProblems(list.rows, withProblems),
                search,
                allTenants,
            ),
        [list.rows, withProblems, search, allTenants],
    );
    const isCreateDBAvailable = useEmMetaAvailable() && uiFactory.onCreateDB !== undefined;
    const SuccessImage = getIllustration('SuccessOperation');

    return (
        <DatabaseDrawerHealthcheck rows={list.rows} key={clusterName} clusterName={clusterName}>
            {(openHealthcheck) => (
                <TenantsTable
                    model={{...list, scrollContainerRef, openHealthcheck}}
                    cluster={{
                        clusterName,
                        additionalTenantsProps,
                        onShowShared: handleSearchChange,
                    }}
                    filteredRows={filteredRows}
                    additionalFilters={[search, withProblems, showDomainDatabase]}
                    controls={
                        <React.Fragment>
                            <Search
                                tableFilter
                                value={search}
                                onChange={handleSearchChange}
                                placeholder={i18n('context_search-databases')}
                                className={b('search')}
                            />
                            <ProblemFilter
                                value={withProblems}
                                onChange={handleWithProblemsChange}
                            />
                        </React.Fragment>
                    }
                    createButton={
                        isCreateDBAvailable && clusterName && !list.isLoading ? (
                            <Button
                                view="action"
                                className={BRAND_BUTTON_CLASS}
                                onClick={() => uiFactory.onCreateDB?.({clusterName, domainRoot})}
                            >
                                <Icon data={CirclePlus} />
                                {i18n('create-database')}
                            </Button>
                        ) : null
                    }
                    emptyState={withProblems ? <SuccessImage width={200} height={200} /> : null}
                />
            )}
        </DatabaseDrawerHealthcheck>
    );
}
