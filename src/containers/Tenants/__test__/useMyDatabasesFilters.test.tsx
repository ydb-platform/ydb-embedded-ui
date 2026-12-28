import React from 'react';

import {configureStore} from '@reduxjs/toolkit';
import {act, renderHook} from '@testing-library/react';
import {createMemoryHistory} from 'history';
import {Provider} from 'react-redux';
import {Router} from 'react-router-dom';
import {QueryParamProvider, useQueryParams} from 'use-query-params';
import {ReactRouter5Adapter} from 'use-query-params/adapters/react-router-5';

import homePageSearch from '../../../store/reducers/homePageSearch';
import {prepareTenants} from '../../../store/reducers/tenants/utils';
import {useHomePageSearchInput} from '../../HomePage/useHomePageSearch';
import {filterValuesParam} from '../environmentFilters';
import {isMyDatabase, useMyDatabasesFilters} from '../useMyDatabasesFilters';

const allTenants = prepareTenants([
    {Name: '/db/orders', Cluster: 'alpha', Type: 'Dedicated'},
    {
        Name: '/db/orders-archive',
        Cluster: 'beta',
        Type: 'Serverless',
        UserAttributes: {database_id: 'inherited-id'},
    },
    {Name: '/db/archive', Cluster: 'beta', Type: 'Serverless'},
    {Name: '/db/shared', Type: 'Shared', UserAttributes: {database_id: 'inherited-id'}},
]);
const rows = allTenants.filter(isMyDatabase);

function createContext(query = '') {
    const store = configureStore({reducer: {homePageSearch}});
    const history = createMemoryHistory({initialEntries: [`/home/databases?${query}`]});
    const wrapper = ({children}: {children: React.ReactNode}) => (
        <Provider store={store}>
            <Router history={history}>
                <QueryParamProvider adapter={ReactRouter5Adapter}>{children}</QueryParamProvider>
            </Router>
        </Provider>
    );
    const getQuery = () => new URLSearchParams(history.location.search);
    return {history, getQuery, store, wrapper};
}

function setup(query = '') {
    const context = createContext(query);
    const {result} = renderHook(() => useMyDatabasesFilters(rows, allTenants), {
        wrapper: context.wrapper,
    });
    return {...context, result};
}

function mountSearch(wrapper: ReturnType<typeof createContext>['wrapper']) {
    return renderHook(
        () => {
            const {filters} = useMyDatabasesFilters(rows, allTenants);
            const input = useHomePageSearchInput(
                'databases',
                filters.value.search,
                (search) => filters.update({search}),
                filters.resetVersion,
            );
            return {input, filters};
        },
        {wrapper},
    );
}

describe('useMyDatabasesFilters', () => {
    it('applies a patch in one history update and resets only the common filters', () => {
        const {result, history, getQuery, store} = setup('env=prod&project=p1&project=p2');
        const changes = jest.fn();
        history.listen(changes);

        act(() =>
            result.current.filters.update({
                search: 'orders',
                clusters: ['beta'],
                databaseType: 'Serverless',
            }),
        );

        expect(changes).toHaveBeenCalledTimes(1);
        expect(history.action).toBe('REPLACE');
        expect(getQuery().get('cluster')).toBe('beta');
        expect(getQuery().get('databaseType')).toBe('Serverless');
        expect(getQuery().get('search')).toBe('orders');
        expect(result.current.filteredRows).toEqual([rows[1]]);

        act(() => result.current.filters.update({databaseType: undefined, clusters: []}));
        expect(result.current.filteredRows).toEqual([rows[0], rows[1]]);
        expect(result.current.filters.value.search).toBe('orders');

        act(() => result.current.filters.update({databaseType: 'Dedicated', clusters: ['alpha']}));
        act(() => result.current.filters.reset());
        expect(result.current.filteredRows).toBe(rows);
        expect(getQuery().toString()).toBe('env=prod&project=p1&project=p2');
        expect(store.getState().homePageSearch.databases).toBe('');
    });

    it('clears an extension multiselect through an undefined URL patch', () => {
        const {wrapper, getQuery} = createContext('project=north&project=south&env=test');
        const {result} = renderHook(() => useQueryParams({project: filterValuesParam}), {wrapper});
        act(() => result.current[1]({project: undefined}, 'replaceIn'));
        expect(result.current[0].project).toEqual([]);
        expect(getQuery().toString()).toBe('env=test');
    });

    it.each([
        {action: 'reset', initial: '', expected: ''},
        {action: 'preset', initial: '', expected: ''},
        {action: 'preset', initial: 'orders', expected: 'orders'},
        {action: 'cluster', initial: '', expected: 'draft'},
    ])(
        'handles pending input for $action with applied search "$initial"',
        ({action, initial, expected}) => {
            jest.useFakeTimers();
            try {
                const {wrapper, getQuery, store} = createContext(
                    initial ? 'search=' + initial : '',
                );
                const {result} = mountSearch(wrapper);
                act(() => result.current.input.onChange('draft'));
                expect(result.current.input.value).toBe('draft');
                act(() => {
                    if (action === 'reset') {
                        result.current.filters.reset();
                    } else {
                        result.current.filters.update({
                            clusters: ['beta'],
                            ...(action === 'preset' && {search: initial}),
                        });
                    }
                });
                act(() => jest.advanceTimersByTime(250));
                expect(result.current.input.value).toBe(expected);
                expect(getQuery().get('search')).toBe(expected || null);
                expect(getQuery().get('cluster')).toBe(action === 'reset' ? null : 'beta');
                expect(store.getState().homePageSearch.databases).toBe(expected);
            } finally {
                jest.useRealTimers();
            }
        },
    );

    it.each([
        {pending: '', next: 'next'},
        {pending: 'draft', next: ''},
    ])('keeps "$next" entered while confirming "$pending"', ({pending, next}) => {
        jest.useFakeTimers();
        try {
            const {wrapper, getQuery, store} = createContext();
            const {result} = mountSearch(wrapper);
            act(() => result.current.input.onChange('draft'));
            if (!pending) {
                act(() => result.current.input.onChange(''));
            }
            act(() => {
                jest.advanceTimersByTime(200);
                result.current.input.onChange(next);
            });
            act(() => jest.advanceTimersByTime(200));
            expect(result.current.input.value).toBe(next);
            expect(getQuery().get('search')).toBe(next || null);
            expect(store.getState().homePageSearch.databases).toBe(next);
        } finally {
            jest.useRealTimers();
        }
    });

    it('checks database ID ownership against hidden rows and follows back and forward', () => {
        const {result, history} = setup('search=inherited-id&databaseType=Shared');
        expect(result.current.filters.value.databaseType).toBeUndefined();
        expect(result.current.filteredRows).toEqual([]);

        act(() => history.push('/home/databases?cluster=alpha&cluster=beta&cluster=alpha'));
        expect(result.current.filters.value.clusters).toEqual(['alpha', 'beta']);
        act(() => result.current.filters.update({search: 'orders', databaseType: 'Dedicated'}));
        expect(result.current.filteredRows).toEqual([rows[0]]);

        act(() => history.goBack());
        expect(result.current.filters.value.search).toBe('inherited-id');
        expect(result.current.filteredRows).toEqual([]);

        act(() => history.goForward());
        expect(result.current.filteredRows).toEqual([rows[0]]);
    });

    it('keeps the model and filtered rows stable across changes to extension parameters', () => {
        const query = 'search=orders&cluster=alpha&cluster=beta';
        const {result, history} = setup(query);
        const {filters, filteredRows} = result.current;
        act(() => history.replace(`/home/databases?${query}&project=foo`));
        expect(result.current.filters).toBe(filters);
        expect(result.current.filteredRows).toBe(filteredRows);
    });
});
