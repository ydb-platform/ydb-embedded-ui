import {useThemeValue} from '@gravity-ui/uikit';

import {TENANT_PAGES_IDS} from '../../../store/reducers/tenant/constants';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {cn} from '../../../utils/cn';
import Diagnostics from '../Diagnostics/Diagnostics';
import {Query} from '../Query/Query';
import {TenantAccessError} from '../TenantAccessError';
import {useCurrentSchema} from '../TenantContext';
import {useTenantPage} from '../TenantNavigation/useTenantNavigation';

import './ObjectGeneral.scss';

const b = cn('object-general');

interface ObjectGeneralProps {
    type: EPathType | undefined;
    subType: EPathSubType | undefined;
    diagnosticsAccessError?: unknown;
}

function ObjectGeneral({type, subType, diagnosticsAccessError}: ObjectGeneralProps) {
    const theme = useThemeValue();
    const {path, database, databaseFullPath} = useCurrentSchema();

    const {tenantPage} = useTenantPage();

    const renderPageContent = () => {
        if (tenantPage === TENANT_PAGES_IDS.query) {
            return <Query theme={theme} type={type} subType={subType} />;
        }
        if (diagnosticsAccessError) {
            return (
                <TenantAccessError
                    error={diagnosticsAccessError}
                    source="schema-object"
                    database={database}
                    databaseFullPath={databaseFullPath}
                    path={path}
                />
            );
        }
        return (
            <Diagnostics
                path={path}
                database={database}
                type={type}
                subType={subType}
                databaseFullPath={databaseFullPath}
                databasePagesDisplay="diagnostics"
            />
        );
    };

    return <div className={b()}>{renderPageContent()}</div>;
}

export default ObjectGeneral;
