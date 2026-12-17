import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../../store/reducers/tenant/constants';
import {EPathSubType, EPathType} from '../../../../types/api/schema';
import type {Page} from '../DiagnosticsPages';
import {getPagesByType} from '../DiagnosticsPages';

const BASE_OPTIONS = {
    hasTopicData: true,
    hasBackups: true,
    hasConfigs: true,
    hasAccess: true,
    hasMonitoring: true,
};

describe('DiagnosticsPages', () => {
    test('only exposes topic monitoring for topics with a host renderer', () => {
        const id = TENANT_DIAGNOSTICS_TABS_IDS.topicMonitoring;
        const topic = EPathType.EPathTypePersQueueGroup;
        const options = {...BASE_OPTIONS, hasMonitoring: false, hasTopicMonitoring: true};

        expect(getPagesByType(topic, undefined, BASE_OPTIONS)).not.toContainEqual(
            expect.objectContaining({id}),
        );
        expect(getPagesByType(topic, undefined, options)).toContainEqual({id, title: 'Monitoring'});
        for (const pages of [
            getPagesByType(EPathType.EPathTypeCdcStream, undefined, options),
            getPagesByType(topic, EPathSubType.EPathSubTypeStreamImpl, options),
            getPagesByType(undefined, undefined, {...options, isDatabase: true}),
        ]) {
            expect(pages.map((page) => page.id)).not.toContain(id);
        }
    });

    test.each(['all', 'database'] as const)(
        'includes Replications in the routable %s pages only when supplied by the host',
        (databasePagesDisplay) => {
            const options = {...BASE_OPTIONS, isDatabase: true, databasePagesDisplay};
            const id = TENANT_DIAGNOSTICS_TABS_IDS.replications;
            const getReplicationsPage = (hasReplications: boolean) =>
                getPagesByType(undefined, undefined, {...options, hasReplications}).find(
                    (page) => page.id === id,
                );

            expect(getReplicationsPage(false)).toBeUndefined();
            expect(getReplicationsPage(true)).toEqual({id, title: 'Replications'});
        },
    );

    test('applies badges by tab ID only to visible database pages', () => {
        const tabBadges = {access: {text: 'IAM'}, replications: {text: 'New'}};
        const options = {...BASE_OPTIONS, isDatabase: true, accessTitle: 'Permissions', tabBadges};
        const getBadgedPages = (hasReplications: boolean) =>
            getPagesByType(undefined, undefined, {...options, hasReplications}).filter(
                (page) => page.badge,
            );

        const access = {id: 'access', title: 'Permissions', badge: tabBadges.access};
        expect(getBadgedPages(false)).toEqual([access]);
        expect(getBadgedPages(true)).toEqual([
            access,
            {id: 'replications', title: 'Replications', badge: tabBadges.replications},
        ]);
    });

    test('customizes the access title and badge while preserving the default tab', () => {
        const getAccessPage = (accessTitle?: string, accessBadge?: Page['badge']) =>
            getPagesByType(EPathType.EPathTypeTable, undefined, {
                ...BASE_OPTIONS,
                accessTitle,
                accessBadge,
            }).find((page) => page.id === TENANT_DIAGNOSTICS_TABS_IDS.access);

        const badge = {text: 'New', theme: 'info'} as const;
        expect(getAccessPage('Custom access', badge)).toMatchObject({
            id: 'access',
            title: 'Custom access',
            badge,
        });
        expect(getAccessPage()).toEqual({id: 'access', title: 'Permissions'});
        expect(getAccessPage('')).toEqual(getAccessPage());
        expect(getAccessPage('   ')).toEqual(getAccessPage());
    });

    test('hides storage usage tab for table pages when storage groups handler is unavailable', () => {
        const pages = getPagesByType(EPathType.EPathTypeTable, undefined, {
            ...BASE_OPTIONS,
            hasStorageUsage: false,
        });

        expect(pages.map((page) => page.id)).not.toContain(
            TENANT_DIAGNOSTICS_TABS_IDS.storageUsage,
        );
    });

    test('shows storage usage tab for table pages when storage groups handler is available', () => {
        const pages = getPagesByType(EPathType.EPathTypeTable, undefined, {
            ...BASE_OPTIONS,
            hasStorageUsage: true,
        });

        expect(pages.map((page) => page.id)).toContain(TENANT_DIAGNOSTICS_TABS_IDS.storageUsage);
    });

    test('hides storage usage tab for column table pages when storage groups handler is unavailable', () => {
        const pages = getPagesByType(EPathType.EPathTypeColumnTable, undefined, {
            ...BASE_OPTIONS,
            hasStorageUsage: false,
        });

        expect(pages.map((page) => page.id)).not.toContain(
            TENANT_DIAGNOSTICS_TABS_IDS.storageUsage,
        );
    });

    test('shows info, describe and access pages for secret objects', () => {
        const pages = getPagesByType(EPathType.EPathTypeSecret, undefined, BASE_OPTIONS);

        expect(pages.map((page) => page.id)).toEqual([
            TENANT_DIAGNOSTICS_TABS_IDS.overview,
            TENANT_DIAGNOSTICS_TABS_IDS.describe,
            TENANT_DIAGNOSTICS_TABS_IDS.access,
        ]);
    });

    test('shows backups tab for serverless databases when backups are available', () => {
        const pages = getPagesByType(EPathType.EPathTypeExtSubDomain, undefined, {
            ...BASE_OPTIONS,
            isDatabase: true,
            databaseType: 'Serverless',
        });

        expect(pages.map((page) => page.id)).toContain(TENANT_DIAGNOSTICS_TABS_IDS.backups);
    });

    test('shows access tab for serverless databases when access is available', () => {
        const pages = getPagesByType(EPathType.EPathTypeExtSubDomain, undefined, {
            ...BASE_OPTIONS,
            isDatabase: true,
            databaseType: 'Serverless',
        });

        expect(pages.map((page) => page.id)).toContain(TENANT_DIAGNOSTICS_TABS_IDS.access);
    });

    test('shows access tab for serverless databases in diagnostics pages display mode', () => {
        const pages = getPagesByType(EPathType.EPathTypeExtSubDomain, undefined, {
            ...BASE_OPTIONS,
            isDatabase: true,
            databaseType: 'Serverless',
            databasePagesDisplay: 'diagnostics',
        });

        expect(pages.map((page) => page.id)).toContain(TENANT_DIAGNOSTICS_TABS_IDS.access);
    });

    test.each(['database', 'diagnostics'] as const)(
        'shows nodes tab for non-serverless databases in %s pages display mode',
        (databasePagesDisplay) => {
            const pages = getPagesByType(EPathType.EPathTypeSubDomain, undefined, {
                ...BASE_OPTIONS,
                isDatabase: true,
                databasePagesDisplay,
            });

            expect(pages.map((page) => page.id)).toContain(TENANT_DIAGNOSTICS_TABS_IDS.nodes);
        },
    );

    test('hides access tab for serverless databases when access is unavailable', () => {
        const pages = getPagesByType(EPathType.EPathTypeExtSubDomain, undefined, {
            ...BASE_OPTIONS,
            hasAccess: false,
            isDatabase: true,
            databaseType: 'Serverless',
        });

        expect(pages.map((page) => page.id)).not.toContain(TENANT_DIAGNOSTICS_TABS_IDS.access);
    });

    test('hides backups tab for serverless databases when backups are unavailable', () => {
        const pages = getPagesByType(EPathType.EPathTypeExtSubDomain, undefined, {
            ...BASE_OPTIONS,
            hasBackups: false,
            isDatabase: true,
            databaseType: 'Serverless',
        });

        expect(pages.map((page) => page.id)).not.toContain(TENANT_DIAGNOSTICS_TABS_IDS.backups);
    });

    test('shows backups tab for serverless databases in database pages display mode', () => {
        const pages = getPagesByType(EPathType.EPathTypeExtSubDomain, undefined, {
            ...BASE_OPTIONS,
            isDatabase: true,
            databaseType: 'Serverless',
            databasePagesDisplay: 'database',
        });

        expect(pages.map((page) => page.id)).toContain(TENANT_DIAGNOSTICS_TABS_IDS.backups);
    });

    test('streaming query pages include computationGraph in order', () => {
        const pages = getPagesByType(EPathType.EPathTypeStreamingQuery, undefined, BASE_OPTIONS);

        expect(pages.map((page) => page.id)).toEqual([
            TENANT_DIAGNOSTICS_TABS_IDS.overview,
            TENANT_DIAGNOSTICS_TABS_IDS.computationGraph,
            TENANT_DIAGNOSTICS_TABS_IDS.describe,
            TENANT_DIAGNOSTICS_TABS_IDS.access,
        ]);
    });
});
