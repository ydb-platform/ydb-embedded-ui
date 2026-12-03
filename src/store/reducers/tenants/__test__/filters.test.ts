import {filterTenantsBySearch} from '../filters';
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

    test('finds databases by id', () => {
        expect(getNames('678944-202')).toEqual(['/Root/second']);
    });

    test('finds databases by control plane id', () => {
        expect(getNames('ETN0AAAA')).toEqual(['/Root/first']);
    });

    test('finds databases by database_id from user attributes', () => {
        expect(getNames('etn0bbbb')).toEqual(['/Root/second']);
    });

    test('returns nothing when no field matches', () => {
        expect(getNames('missing')).toEqual([]);
    });
});
