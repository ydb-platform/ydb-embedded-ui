import {
    TENANT_DIAGNOSTICS_TABS_IDS,
    TENANT_PAGE,
    TENANT_PAGES_IDS,
} from '../../../store/reducers/tenant/constants';
import {getSchemaObjectLinkDiagnosticsTab} from '../utils';

describe('getSchemaObjectLinkDiagnosticsTab', () => {
    test('resets database page tabs to diagnostics overview', () => {
        const query = {
            database: '/Root/db',
            [TENANT_PAGE]: TENANT_PAGES_IDS.database,
            diagnosticsTab: TENANT_DIAGNOSTICS_TABS_IDS.storage,
        };

        expect(getSchemaObjectLinkDiagnosticsTab(query)).toBe(TENANT_DIAGNOSTICS_TABS_IDS.overview);
    });

    test('preserves diagnostics page tab for object links', () => {
        const query = {
            database: '/Root/db',
            [TENANT_PAGE]: TENANT_PAGES_IDS.diagnostics,
            diagnosticsTab: TENANT_DIAGNOSTICS_TABS_IDS.topShards,
        };

        expect(getSchemaObjectLinkDiagnosticsTab(query)).toBe(
            TENANT_DIAGNOSTICS_TABS_IDS.topShards,
        );
    });

    test.each(['nodes', 'tablets'])('preserves the shared %s tab for object links', (tab) => {
        expect(getSchemaObjectLinkDiagnosticsTab({diagnosticsTab: tab})).toBe(tab);
    });

    test('resets invalid diagnostics tab for object links', () => {
        expect(getSchemaObjectLinkDiagnosticsTab({diagnosticsTab: 'unknown'})).toBe(
            TENANT_DIAGNOSTICS_TABS_IDS.overview,
        );
    });
});
