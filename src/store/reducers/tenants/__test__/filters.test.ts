import {filterTenantsBySearch, getTenantDomainFilter} from '../filters';
import type {PreparedTenant} from '../types';

function makeTenant(tenant: Partial<PreparedTenant>): PreparedTenant {
    return {
        sharedTenantName: undefined,
        sharedNodeIds: undefined,
        controlPlaneName: '',
        cpu: undefined,
        memory: undefined,
        storage: undefined,
        nodesCount: 0,
        groupsCount: 0,
        ...tenant,
    };
}

describe('filterTenantsBySearch', () => {
    const tenants = [
        makeTenant({
            Name: '/Root/first',
            Id: '72057594046678944-101',
            controlPlaneName: 'first-cp-name',
            ControlPlane: {id: 'etn0aaaafirst'},
        }),
        makeTenant({
            Name: '/Root/second',
            Id: '72057594046678944-202',
            UserAttributes: {database_id: 'etn0bbbbsecond'},
        }),
        makeTenant({Name: '/Root/third'}),
    ];

    const getNames = (search: string) =>
        filterTenantsBySearch(tenants, search).map((tenant) => tenant.Name);

    test('returns all databases for empty search', () => {
        expect(getNames('  ')).toEqual(['/Root/first', '/Root/second', '/Root/third']);
    });

    test('finds databases by name and control plane name', () => {
        expect(getNames('SECOND')).toEqual(['/Root/second']);
        expect(getNames('cp-name')).toEqual(['/Root/first']);
    });

    test('converts only the mistyped part of a path and treats punctuation literally', () => {
        const rows = [
            makeTenant({Name: '/prod/test.dev-01'}),
            makeTenant({Name: '/prod/testXdev-01'}),
            makeTenant({Name: '/prod/еуые.dev-01', controlPlaneName: 'prod/test.dev-01'}),
        ];
        expect(filterTenantsBySearch(rows, 'prod/ЕУЫЕ.dev-01')).toEqual([rows[0], rows[2]]);
    });

    test('matches a full path typed on the Russian layout including slashes and dots', () => {
        const rows = [makeTenant({Name: '/Root/test.dev'})];
        expect(filterTenantsBySearch(rows, '.Кщще.еуыеювум')).toEqual(rows);
    });

    test('matches Cyrillic names typed on an English keyboard', () => {
        const rows = [makeTenant({Name: '/Root/db', controlPlaneName: 'Привет.База'})];
        expect(filterTenantsBySearch(rows, 'Ghbdtn')).toEqual(rows);
        expect(filterTenantsBySearch(rows, 'Ghbdtn/<fpf')).toEqual(rows);
    });

    test('finds databases by id', () => {
        expect(getNames('678944-202')).toEqual(['/Root/second']);
    });

    test('finds databases by control plane id', () => {
        expect(getNames('ETN0AAAA')).toEqual(['/Root/first']);
    });

    test('finds databases by database_id from user attributes', () => {
        expect(getNames('etn0bbbb')).toEqual(['/Root/second']);
    });

    test('finds databases by ids from KnownIds', () => {
        const metaTenants = [
            makeTenant({
                Name: '/Root/warehouse',
                Id: 'warehouse-cp-id',
                KnownIds: ['72057594046678944-101'],
                ControlPlane: {id: 'warehouse-cp-id'},
            }),
            makeTenant({Name: '/Root/other', Id: '72057594046678944-202'}),
        ];

        const result = filterTenantsBySearch(metaTenants, '72057594046678944-101');

        expect(result.map((tenant) => tenant.Name)).toEqual(['/Root/warehouse']);
    });

    describe('database_id shared with serverless databases', () => {
        const shared = makeTenant({
            Name: '/Root/yq-shared',
            Type: 'Shared',
            Id: 'shared-cp-id',
            KnownIds: ['72057594046678944-1'],
            ControlPlane: {id: 'shared-cp-id'},
            UserAttributes: {database_id: 'shared-cp-id'},
        });
        const serverlessA = makeTenant({
            Name: '/Root/yq-a',
            Type: 'Serverless',
            Id: '72057594046678944-2',
            ResourceId: 'shared-cp-id',
            UserAttributes: {database_id: 'shared-cp-id'},
        });
        const serverlessB = makeTenant({
            Name: '/Root/yq-b',
            Type: 'Serverless',
            Id: '72057594046678944-3',
            ResourceId: 'shared-cp-id',
            UserAttributes: {database_id: 'shared-cp-id'},
        });

        const searchNames = (rows: PreparedTenant[]) =>
            filterTenantsBySearch(rows, 'shared-cp-id').map((tenant) => tenant.Name);

        test('finds only the shared database by its id', () => {
            expect(searchNames([shared, serverlessA, serverlessB])).toEqual(['/Root/yq-shared']);
        });

        test('finds nothing when the shared database is not in the list', () => {
            expect(searchNames([serverlessA, serverlessB])).toEqual([]);
            expect(searchNames([serverlessA])).toEqual([]);
        });
    });

    test('determines database_id ownership by all databases, not by the filtered rows', () => {
        const shared = makeTenant({
            Name: '/Root/yq-shared',
            Type: 'Shared',
            Id: 'viewer-shared',
            UserAttributes: {database_id: 'shared-cp-id'},
        });
        const serverlessA = makeTenant({
            Name: '/Root/yq-a',
            Type: 'Serverless',
            Id: 'viewer-a',
            ResourceId: 'viewer-shared',
            UserAttributes: {database_id: 'shared-cp-id'},
        });
        const serverlessB = makeTenant({
            Name: '/Root/yq-b',
            Type: 'Serverless',
            Id: 'viewer-b',
            ResourceId: 'viewer-shared',
            UserAttributes: {database_id: 'shared-cp-id'},
        });
        const allTenants = [shared, serverlessA, serverlessB];

        // Rows are already narrowed by another filter, e.g. "With problems"
        expect(filterTenantsBySearch([serverlessA], 'shared-cp-id', allTenants)).toEqual([]);
        expect(filterTenantsBySearch(allTenants, 'shared-cp-id', allTenants)).toEqual([]);
        expect(filterTenantsBySearch([serverlessA], 'viewer-a', allTenants)).toEqual([serverlessA]);
    });

    test('keeps databases without searchable fields when search is empty', () => {
        const rows = [makeTenant({Name: ''}), makeTenant({Name: '/Root/named'})];

        expect(filterTenantsBySearch(rows, '')).toBe(rows);
        expect(filterTenantsBySearch(rows, '   ')).toBe(rows);
        expect(filterTenantsBySearch(rows, 'literal')).toEqual([]);
    });

    test('returns nothing when no field matches', () => {
        expect(getNames('missing')).toEqual([]);
    });
});

test('hides the cluster domain only when there are other Viewer databases', () => {
    const domain = makeTenant({Name: '/Root', Type: 'Domain'});
    const pending = makeTenant({Id: 'pending', Type: 'Dedicated', isControlPlaneOnly: true});
    const running = makeTenant({Name: '/Root/running', Type: 'Dedicated'});

    const single = [domain, pending];
    const multiple = [domain, running, pending];
    expect(single.filter(getTenantDomainFilter(single, false))).toEqual(single);
    expect(multiple.filter(getTenantDomainFilter(multiple, false))).toEqual([running, pending]);
    expect(multiple.filter(getTenantDomainFilter(multiple, true))).toEqual(multiple);
});
