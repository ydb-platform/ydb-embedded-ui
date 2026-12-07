import type {TUserToken} from '../../../../types/api/whoami';
import {prepareTenants} from '../../tenants/utils';
import {
    getDatabaseAvailability,
    getDatabasePath,
    getTenantName,
    isTenantRequestReady,
    matchesDatabase,
} from '../availability';
import type {ControlPlaneTenant, RuntimeTenant} from '../availability';

const raw = {Id: 'id', Name: '/db', ControlPlane: {id: 'id'}};
const cp: ControlPlaneTenant = {...raw, availability: 'control-plane'};
const runtime: RuntimeTenant = {...prepareTenants([raw])[0], availability: 'runtime'};
const whoamiData: TUserToken = {UserSID: 'user', IsViewerAllowed: true};
const operational = {status: 400, data: 'Failed to resolve database nodes'};
const unresolvedDatabase = {status: 400, data: 'Failed to resolve database'};
const isDatabaseAccessError = (error: unknown) => error === unresolvedDatabase;

const ready = {
    database: '/db',
    composite: true,
    whoamiData,
    clusterInfoResolved: true,
};

test('the database name falls back to the control plane path, then to its name', () => {
    const ControlPlane = {id: 'id', name: 'root/db', labels: {database_path: '/Root/db'}};
    expect(getTenantName({Name: '/db', ControlPlane})).toBe('/db');
    expect(getTenantName({Name: '', ControlPlane})).toBe('/Root/db');
    expect(getTenantName({ControlPlane: {id: 'id', name: 'root/db'}})).toBe('root/db');
    expect(getTenantName({ControlPlane: {id: 'id'}})).toBeUndefined();
    expect(getTenantName(undefined)).toBeUndefined();
});

test('the database path is never the control plane display name', () => {
    const labels = {database_path: '/Root/db'};
    expect(getDatabasePath({Name: '/db', ControlPlane: {name: 'Production West', labels}})).toBe(
        '/db',
    );
    expect(getDatabasePath({ControlPlane: {name: 'Production West', labels}})).toBe('/Root/db');
    expect(getDatabasePath({ControlPlane: {id: 'id', name: 'Production West'}})).toBeUndefined();
});

describe('matchesDatabase', () => {
    const tenant = {
        Id: 'viewer-id',
        Name: '/Root/db',
        ControlPlane: {id: 'cp-id', name: 'display', labels: {database_path: '/cp/path'}},
    };

    test.each([
        ['the runtime name', '/Root/db', undefined, true],
        ['the control plane path', '/cp/path', undefined, true],
        ['the control plane id in place of the path', 'cp-id', undefined, true],
        ['the runtime id in place of the path', 'viewer-id', undefined, true],
        ['the control plane id from the link', '/alias', 'cp-id', true],
        ['the runtime id from the link', '/alias', 'viewer-id', true],
        ['a path found despite a wrong id', '/Root/db', 'other-id', true],
        ['the control plane display name', 'display', 'display', false],
        ['an unknown path and id', '/alias', 'other-id', false],
    ])('%s', (_name, database, databaseId, expected) => {
        expect(matchesDatabase(tenant, database, databaseId)).toBe(expected);
    });

    test('the id from the link is enough to show control plane data', () => {
        const params = {...ready, database: '/alias', tenantData: cp};
        expect(getDatabaseAvailability(params).status).toBe('unavailable');
        expect(getDatabaseAvailability({...params, databaseId: 'id'}).status).toBe('control-plane');
    });
});

describe('getDatabaseAvailability', () => {
    test.each(['id', '/db'])('selects CP by its ID or canonical path: %s', (database) => {
        expect(getDatabaseAvailability({...ready, database, tenantData: cp})).toEqual({
            status: 'control-plane',
            tenant: cp,
        });
    });

    test('never matches the CP display name and requires a CP identity', () => {
        expect(
            getDatabaseAvailability({
                ...ready,
                database: 'display',
                tenantData: {...cp, ControlPlane: {id: 'id', name: 'display'}},
            }).status,
        ).toBe('unavailable');
        expect(getDatabaseAvailability({...ready, tenantData: {...cp, ControlPlane: {}}})).toEqual({
            status: 'unavailable',
            error: {status: 503, data: undefined},
        });
    });

    test('an operational whoami failure without CP reports the outage', () => {
        expect(getDatabaseAvailability({...ready, tenantData: runtime})).toEqual({
            status: 'runtime',
            tenant: runtime,
        });
        // Not `runtime`: the regular page would replace an open editor with the whoami error
        expect(
            getDatabaseAvailability({
                ...ready,
                whoamiData: undefined,
                whoamiError: operational,
                tenantData: {...runtime, ControlPlane: undefined},
            }),
        ).toEqual({status: 'unavailable', error: operational});
        expect(
            getDatabaseAvailability({
                ...ready,
                whoamiError: operational,
                tenantData: runtime,
                tenantError: operational,
            }),
        ).toEqual({status: 'unavailable', error: operational});
    });

    test('a healthy composite with an operational whoami failure shows CP', () => {
        expect(
            getDatabaseAvailability({...ready, whoamiError: operational, tenantData: runtime})
                .status,
        ).toBe('control-plane');
        expect(
            getDatabaseAvailability({
                ...ready,
                database: '/other',
                whoamiError: operational,
                tenantData: runtime,
            }).status,
        ).toBe('unavailable');
    });

    test('a configured database error does not apply to a capabilities request', () => {
        expect(
            getDatabaseAvailability({
                ...ready,
                capabilitiesError: unresolvedDatabase,
                tenantData: cp,
                isDatabaseAccessError,
            }).status,
        ).toBe('control-plane');
    });

    test('without an access error override, a whoami 400 can still show CP', () => {
        expect(
            getDatabaseAvailability({...ready, whoamiError: unresolvedDatabase, tenantData: cp})
                .status,
        ).toBe('control-plane');
    });

    test.each([
        ['tenant', unresolvedDatabase],
        ['whoami', unresolvedDatabase],
        ['tenant', {status: 403}],
        ['whoami', {status: 403}],
        ['capabilities', {status: 403}],
    ])('%s access failure wins over retained data: %j', (source, error) => {
        expect(
            getDatabaseAvailability({
                ...ready,
                tenantData: cp,
                [`${source}Error`]: error,
                isDatabaseAccessError,
            }),
        ).toEqual({status: 'access-error', error, source});
    });

    test('a denied tenant request wins over an operational whoami failure', () => {
        const error = {status: 403};
        expect(
            getDatabaseAvailability({...ready, whoamiError: operational, tenantError: error}),
        ).toEqual({status: 'access-error', error, source: 'tenant'});
    });

    test('a failed request never authorizes retained CP, but keeps retained runtime', () => {
        expect(
            getDatabaseAvailability({...ready, tenantData: cp, tenantError: operational}),
        ).toEqual({status: 'unavailable', error: operational});
        expect(
            getDatabaseAvailability({...ready, tenantData: runtime, tenantError: operational}),
        ).toEqual({status: 'runtime', tenant: runtime});
    });

    test('a cold composite failure keeps the regular page', () => {
        expect(getDatabaseAvailability({...ready, tenantError: operational})).toEqual({
            status: 'runtime',
        });
        expect(getDatabaseAvailability(ready)).toEqual({status: 'loading'});
    });

    test('a response without the database and without the runtime is an outage', () => {
        const tenantError = {code: 'EMPTY_TENANT_INFO', metaErrors: {viewer: 'no nodes'}};
        const unavailable = {status: 'unavailable', error: {status: 503, data: 'no nodes'}};
        expect(getDatabaseAvailability({...ready, tenantError})).toEqual(unavailable);
        expect(getDatabaseAvailability({...ready, tenantData: runtime, tenantError})).toEqual(
            unavailable,
        );
        // A composite response without errors has just no such database
        expect(
            getDatabaseAvailability({...ready, tenantError: {code: 'EMPTY_TENANT_INFO'}}).status,
        ).toBe('runtime');
    });

    test('without the composite API the regular data flow is used', () => {
        expect(getDatabaseAvailability({...ready, composite: false})).toEqual({status: 'legacy'});
    });
});

describe('isTenantRequestReady', () => {
    test.each([
        ['pending whoami', undefined, undefined, true, false],
        ['pending cluster settings for a Viewer', {IsViewerAllowed: true}, undefined, false, false],
        ['loaded cluster settings for a Viewer', {IsViewerAllowed: true}, undefined, true, true],
        [
            'non-Viewer uses the default API policy',
            {IsViewerAllowed: false},
            undefined,
            false,
            true,
        ],
        ['operational whoami failure uses the default policy', undefined, operational, false, true],
        ['whoami 400 without an access error override', undefined, unresolvedDatabase, true, true],
        ['whoami 401', undefined, {status: 401}, true, false],
        ['whoami 403 with retained data', {IsViewerAllowed: true}, {status: 403}, true, false],
    ])('%s', (_name, data, whoamiError, clusterInfoResolved, expected) => {
        expect(
            isTenantRequestReady({
                whoamiData: data as TUserToken | undefined,
                whoamiError,
                clusterInfoResolved,
            }),
        ).toBe(expected);
    });

    test('a configured access denial blocks a whoami 400', () => {
        expect(
            isTenantRequestReady({
                whoamiError: unresolvedDatabase,
                clusterInfoResolved: true,
                isDatabaseAccessError,
            }),
        ).toBe(false);
    });
});
