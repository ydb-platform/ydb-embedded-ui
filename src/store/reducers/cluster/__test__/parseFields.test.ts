import {
    parseCoresUrl,
    parseLinksField,
    parseLoggingUrls,
    parseMonitoringField,
    parseSettingsField,
    parseTraceField,
} from '../parseFields';

// Mock console.error to avoid Jest issues with error logging
const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

afterAll(() => {
    consoleErrorSpy.mockRestore();
});

describe('parseCoresUrl', () => {
    test('It should parse stringified json with cores url', () => {
        expect(parseCoresUrl('{"url":"https://coredumps.com?cluster=my_cluster"}')).toEqual({
            url: 'https://coredumps.com?cluster=my_cluster',
        });
    });

    test('It should return undefined if input is undefined', () => {
        expect(parseCoresUrl(undefined)).toEqual(undefined);
    });
    test('It should return undefined if input is incorrect', () => {
        expect(parseCoresUrl('hello')).toEqual(undefined);
    });

    test('It should return the object as-is if input is already an object', () => {
        const coresObject = {url: 'https://coredumps.com?cluster=my_cluster'};
        expect(parseCoresUrl(coresObject)).toEqual(coresObject);
    });
});

describe('parseLoggingUrls', () => {
    test('It should parse stringified json with logging and slo logs urls', () => {
        expect(
            parseLoggingUrls(
                '{"url":"https://logging.com/logs?cluster=my_cluster","slo_logs_url":"https://logging.com/slo-logs?cluster=my_cluster"}',
            ),
        ).toEqual({
            url: 'https://logging.com/logs?cluster=my_cluster',
            slo_logs_url: 'https://logging.com/slo-logs?cluster=my_cluster',
        });
    });
    test('It should parse stringified json with only logging url', () => {
        expect(parseLoggingUrls('{"url":"https://logging.com/logs?cluster=my_cluster"}')).toEqual({
            url: 'https://logging.com/logs?cluster=my_cluster',
        });
    });
    test('It should parse stringified json with only slo logs url', () => {
        expect(
            parseLoggingUrls('{"slo_logs_url":"https://logging.com/slo-logs?cluster=my_cluster"}'),
        ).toEqual({
            slo_logs_url: 'https://logging.com/slo-logs?cluster=my_cluster',
        });
    });
    test('It should return undefined if input is undefined', () => {
        expect(parseLoggingUrls(undefined)).toEqual(undefined);
    });
    test('It should return undefined if input is incorrect', () => {
        expect(parseLoggingUrls('hello')).toEqual(undefined);
    });

    test('It should return the object as-is if input is already an object', () => {
        const loggingObject = {
            url: 'https://logging.com/logs?cluster=my_cluster',
            slo_logs_url: 'https://logging.com/slo-logs?cluster=my_cluster',
        };
        expect(parseLoggingUrls(loggingObject)).toEqual(loggingObject);
    });

    test('It should return the object as-is if input is already an object with only url', () => {
        const loggingObject = {url: 'https://logging.com/logs?cluster=my_cluster'};
        expect(parseLoggingUrls(loggingObject)).toEqual(loggingObject);
    });

    test('It should return the object as-is if input is already an object with only slo_logs_url', () => {
        const loggingObject = {slo_logs_url: 'https://logging.com/slo-logs?cluster=my_cluster'};
        expect(parseLoggingUrls(loggingObject)).toEqual(loggingObject);
    });
});

describe('parseMonitoringField', () => {
    test('It should parse stringified json with monitoring data', () => {
        expect(
            parseMonitoringField(
                '{"monitoring_url":"https://monitoring.com","serverless_dashboard":"serverless","cluster_dashboard":"cluster","host":"cluster","slot":"static","cluster_name":"my_cluster"}',
            ),
        ).toEqual({
            monitoring_url: 'https://monitoring.com',
            serverless_dashboard: 'serverless',
            cluster_dashboard: 'cluster',
            host: 'cluster',
            slot: 'static',
            cluster_name: 'my_cluster',
        });
    });

    test('It should return undefined if input is undefined', () => {
        expect(parseMonitoringField(undefined)).toEqual(undefined);
    });

    test('It should return undefined if input is empty string', () => {
        expect(parseMonitoringField('')).toEqual(undefined);
    });

    test('It should return cluster_name for plain string', () => {
        expect(parseMonitoringField('https://monitoring.com/some_value')).toEqual(
            'https://monitoring.com/some_value',
        );
    });

    test('It should trim plain string input', () => {
        expect(parseMonitoringField('  ydb_testing_s3  ')).toEqual('ydb_testing_s3');
    });

    test('It should return undefined if parsed json does not match schema', () => {
        expect(parseMonitoringField('{"host":"cluster"}')).toEqual(undefined);
    });

    test('It should return parsed object if input is already an object matching schema', () => {
        const monitoringObject = {
            monitoring_url: 'https://monitoring.com',
            dedicated_dashboard: 'dedicated',
        };
        expect(parseMonitoringField(monitoringObject)).toEqual(monitoringObject);
    });
});

describe('parseTraceField', () => {
    test('It should parse stringified json with trace view url', () => {
        expect(parseTraceField('{"url":"https://tracing.com/trace?cluster=my_cluster"}')).toEqual({
            url: 'https://tracing.com/trace?cluster=my_cluster',
        });
    });

    test('It should return undefined if input is undefined', () => {
        expect(parseTraceField(undefined)).toEqual(undefined);
    });

    test('It should return undefined if input is empty string', () => {
        expect(parseTraceField('')).toEqual(undefined);
    });

    test('It should return undefined if input is incorrect json', () => {
        expect(parseTraceField('hello')).toEqual(undefined);
    });

    test('It should return undefined if parsed json does not match schema', () => {
        expect(parseTraceField('{"invalid":"field"}')).toEqual(undefined);
    });

    test('It should return the object as-is if input is already an object', () => {
        const traceObject = {url: 'https://tracing.com/trace?cluster=my_cluster'};
        expect(parseTraceField(traceObject)).toEqual(traceObject);
    });
});

describe.each(['object', 'JSON'])('parseSettingsField (%s)', (format) => {
    const otherSettings = {
        use_meta_proxy: false,
        cluster_domain: 'example.test',
        cluster_external_name: 'external',
    };

    test.each([true, false, undefined])('preserves use_database_id=%s', (useDatabaseId) => {
        const settings = {...otherSettings, use_database_id: useDatabaseId};
        const parsed = parseSettingsField(format === 'JSON' ? JSON.stringify(settings) : settings);

        expect(parsed).toEqual(settings);
    });

    test.each([true, false, undefined])('preserves unavailable=%s', (unavailable) => {
        const settings = {...otherSettings, unavailable};
        const parsed = parseSettingsField(format === 'JSON' ? JSON.stringify(settings) : settings);

        expect(parsed).toEqual(settings);
    });

    test.each([null, 'true'])('preserves other settings when unavailable=%s', (unavailable) => {
        const json = JSON.stringify({...otherSettings, unavailable});
        const parsed = parseSettingsField(format === 'JSON' ? json : JSON.parse(json));

        expect(parsed).toMatchObject(otherSettings);
        expect(parsed?.unavailable).not.toBe(true);
    });
});

describe('parseLinksField', () => {
    test('It should parse stringified json with links array', () => {
        expect(
            parseLinksField(
                '[{"title":"Node dashboard","url":"https://monitoring.com/node?host={nodeHostname}","type":"node"}]',
            ),
        ).toEqual([
            {
                title: 'Node dashboard',
                url: 'https://monitoring.com/node?host={nodeHostname}',
                type: 'node',
            },
        ]);
    });

    test('It should parse stringified json with multiple links of different types', () => {
        const input = JSON.stringify([
            {
                title: 'Cluster monitoring',
                url: 'https://monitoring.com/cluster?balancer={cluster.balancer}',
                type: 'cluster',
            },
            {
                title: 'Database dashboard',
                url: 'https://monitoring.com/db?name={database}',
                type: 'database',
            },
            {
                title: 'Node dashboard',
                url: 'https://monitoring.com/node?host={nodeHostname}',
                type: 'node',
            },
        ]);

        expect(parseLinksField(input)).toEqual([
            {
                title: 'Cluster monitoring',
                url: 'https://monitoring.com/cluster?balancer={cluster.balancer}',
                type: 'cluster',
            },
            {
                title: 'Database dashboard',
                url: 'https://monitoring.com/db?name={database}',
                type: 'database',
            },
            {
                title: 'Node dashboard',
                url: 'https://monitoring.com/node?host={nodeHostname}',
                type: 'node',
            },
        ]);
    });

    test('It should return undefined if input is undefined', () => {
        expect(parseLinksField(undefined)).toEqual(undefined);
    });

    test('It should return undefined if input is incorrect', () => {
        expect(parseLinksField('hello')).toEqual(undefined);
    });

    test('It should return undefined if input is invalid json array with missing required fields', () => {
        expect(parseLinksField('[{"title":"Link"}]')).toEqual(undefined);
    });

    test('It should parse links with unknown type values', () => {
        expect(
            parseLinksField('[{"title":"Link","url":"https://example.com","type":"custom"}]'),
        ).toEqual([{title: 'Link', url: 'https://example.com', type: 'custom'}]);
    });

    test('It should return the array as-is if input is already an array', () => {
        const linksArray = [
            {
                title: 'Node dashboard',
                url: 'https://monitoring.com/node?host={nodeHostname}',
                type: 'node' as const,
            },
        ];
        expect(parseLinksField(linksArray)).toEqual(linksArray);
    });

    test('It should parse empty array', () => {
        expect(parseLinksField('[]')).toEqual([]);
    });
});

describe('parseSettingsField', () => {
    test('It should keep auth_service from stringified json', () => {
        expect(parseSettingsField('{"auth_service":"preprod","use_meta_proxy":false}')).toEqual({
            auth_service: 'preprod',
            use_meta_proxy: false,
        });
    });
    test('It should parse stringified json the same way as an object', () => {
        const settings = {
            unavailable: true,
            use_meta_proxy: false,
            use_database_id: true,
            auth_service: 'preprod',
            cluster_domain: 'example.com',
            cluster_external_name: 'external',
        };

        expect(parseSettingsField(JSON.stringify(settings))).toEqual(parseSettingsField(settings));
    });
    test('It should keep other settings when auth_service is null', () => {
        expect(parseSettingsField('{"unavailable":true,"auth_service":null}')).toEqual({
            unavailable: true,
            auth_service: undefined,
        });
    });
    test('It should keep other settings when auth_service is not a string', () => {
        expect(parseSettingsField('{"use_meta_proxy":true,"auth_service":42}')).toEqual({
            use_meta_proxy: true,
            auth_service: undefined,
        });
    });
    test('It should keep empty auth_service as is', () => {
        expect(parseSettingsField('{"auth_service":""}')).toEqual({auth_service: ''});
    });
});
