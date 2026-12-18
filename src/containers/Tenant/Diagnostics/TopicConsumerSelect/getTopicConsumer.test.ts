import {getTopicConsumer} from './getTopicConsumer';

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
    expect(getTopicConsumer(consumers, name)).toEqual({name, type});
});

test('ignores a stale or empty selection', () => {
    expect(getTopicConsumer(undefined, 'reader')).toBeUndefined();
    expect(getTopicConsumer(consumers, 'removed')).toBeUndefined();
    expect(getTopicConsumer(consumers, undefined)).toBeUndefined();
    expect(getTopicConsumer([{name: ''}], '')).toBeUndefined();
});
