import {getMonitoringConsumer} from './getMonitoringConsumer';

const consumers = [
    {name: 'reader', streaming_consumer_type: {}},
    {name: 'queue', shared_consumer_type: {}},
    {name: 'legacy'},
];

test.each([
    ['reader', 'streaming'],
    ['queue', 'shared'],
    ['legacy', 'unknown'],
])('identifies the type of the selected consumer %s', (name, type) => {
    expect(getMonitoringConsumer(consumers, name)).toEqual({name, type});
});

test('does not pass a stale or empty consumer to the host', () => {
    expect(getMonitoringConsumer(undefined, 'reader')).toBeUndefined();
    expect(getMonitoringConsumer(consumers, 'removed')).toBeUndefined();
    expect(getMonitoringConsumer(consumers, undefined)).toBeUndefined();
    expect(getMonitoringConsumer([{name: ''}], '')).toBeUndefined();
});
