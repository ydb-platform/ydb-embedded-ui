import React from 'react';

import {configureStore} from '@reduxjs/toolkit';
import {act, renderHook} from '@testing-library/react';
import {createMemoryHistory} from 'history';
import {Provider} from 'react-redux';
import {Router} from 'react-router-dom';
import {QueryParamProvider} from 'use-query-params';
import {ReactRouter5Adapter} from 'use-query-params/adapters/react-router-5';

import homePageSearch from '../../../store/reducers/homePageSearch';
import type {HomePageList} from '../../../store/reducers/homePageSearch';
import {useHomePageSearch, useHomePageSearchInput} from '../useHomePageSearch';

function setup(url = '/home/clusters') {
    const store = configureStore({reducer: {homePageSearch}});
    const history = createMemoryHistory({initialEntries: [url]});
    const wrapper = ({children}: {children: React.ReactNode}) => (
        <Provider store={store}>
            <Router history={history}>
                <QueryParamProvider adapter={ReactRouter5Adapter}>{children}</QueryParamProvider>
            </Router>
        </Provider>
    );
    const mount = (list?: HomePageList) => renderHook(() => useHomePageSearch(list), {wrapper});
    const mountInput = (list: HomePageList) =>
        renderHook(
            () => {
                const {search, handleSearchChange} = useHomePageSearch(list);
                return useHomePageSearchInput(list, search, handleSearchChange);
            },
            {wrapper},
        );
    const getSaved = (list: HomePageList) => store.getState().homePageSearch[list];
    const getUrlSearch = () => new URLSearchParams(history.location.search).get('search');

    return {mount, mountInput, history, getSaved, getUrlSearch};
}

describe('useHomePageSearch', () => {
    it('opens the search from the URL and saves it', () => {
        const {mount, getSaved} = setup('/home/clusters?search=from-link');
        const {result} = mount('clusters');

        expect(result.current.search).toBe('from-link');
        expect(getSaved('clusters')).toBe('from-link');
    });

    it('puts the saved search back after the list was left', () => {
        const {mount, history, getUrlSearch} = setup();
        const clusters = mount('clusters');
        act(() => clusters.result.current.handleSearchChange('prod'));
        expect(getUrlSearch()).toBe('prod');

        clusters.unmount();
        act(() => history.replace('/home/clusters'));
        const {result} = mount('clusters');

        expect(result.current.search).toBe('prod');
        expect(getUrlSearch()).toBe('prod');
    });

    it('keeps a separate search for each list', () => {
        const {mount, history, getSaved, getUrlSearch} = setup();
        const clusters = mount('clusters');
        act(() => clusters.result.current.handleSearchChange('prod'));
        clusters.unmount();

        act(() => history.replace('/home/databases'));
        const databases = mount('databases');
        expect(databases.result.current.search).toBe('');
        expect(getUrlSearch()).toBeNull();

        act(() => databases.result.current.handleSearchChange('billing'));
        expect(getSaved('clusters')).toBe('prod');
        expect(getSaved('databases')).toBe('billing');
    });

    it('does not restore a search that was cleared', () => {
        const {mount, history, getUrlSearch} = setup('/home/clusters?search=prod');
        const clusters = mount('clusters');
        act(() => clusters.result.current.handleSearchChange(''));
        expect(getUrlSearch()).toBeNull();

        clusters.unmount();
        act(() => history.replace('/home/clusters'));

        expect(mount('clusters').result.current.search).toBe('');
    });

    it('follows the URL on back navigation', () => {
        const {mount, history, getSaved, getUrlSearch} = setup();
        const {result} = mount('clusters');
        act(() => result.current.handleSearchChange('A'));

        // The same tab is opened again by a link without a search
        act(() => history.push('/home/clusters'));
        expect(result.current.search).toBe('A');
        expect(getUrlSearch()).toBe('A');

        act(() => result.current.handleSearchChange('B'));
        expect(getSaved('clusters')).toBe('B');

        act(() => history.goBack());
        expect(result.current.search).toBe('A');
        expect(getSaved('clusters')).toBe('A');

        act(() => history.push('/home/clusters'));
        expect(result.current.search).toBe('A');
    });

    it('uses only the URL without a list', () => {
        const {mount, getSaved, getUrlSearch} = setup('/cluster/tenants');
        const {result} = mount();

        act(() => result.current.handleSearchChange('db'));

        expect(result.current.search).toBe('db');
        expect(getUrlSearch()).toBe('db');
        expect(getSaved('clusters')).toBe('');
        expect(getSaved('databases')).toBe('');
    });
});

describe('useHomePageSearchInput', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it.each(['pending', ''])('remembers %p when leaving before the debounce', (text) => {
        const {mount, mountInput, history, getUrlSearch, getSaved} = setup(
            '/home/clusters?search=old',
        );
        const {result, unmount} = mountInput('clusters');

        act(() => result.current.onChange(text));
        act(() => jest.advanceTimersByTime(199));
        expect(getSaved('clusters')).toBe('old');
        expect(getUrlSearch()).toBe('old');
        act(() => {
            history.replace('/home/databases?search=db');
            unmount();
        });
        const databases = mount('databases');
        act(() => jest.advanceTimersByTime(200));
        expect(getUrlSearch()).toBe('db');
        expect(getSaved('clusters')).toBe(text);
        databases.unmount();

        act(() => history.replace('/home/clusters'));
        expect(mount('clusters').result.current.search).toBe(text);
        expect(getUrlSearch()).toBe(text || null);
    });

    it('discards a draft when the same list remounts in another environment', () => {
        const {mountInput, history, getSaved, getUrlSearch} = setup('/home/databases?env=first');
        const {result, unmount} = mountInput('databases');
        act(() => result.current.onChange('draft'));
        act(() => {
            history.replace('/home/databases?env=second');
            unmount();
        });
        const next = mountInput('databases');
        act(() => jest.advanceTimersByTime(250));
        expect(next.result.current.value).toBe('');
        expect(getSaved('databases')).toBe('');
        expect(getUrlSearch()).toBeNull();
    });

    it('discards pending input when a new URL supplies a different search', () => {
        const {history, getUrlSearch, getSaved, mountInput} = setup(
            '/home/databases?search=orders',
        );
        const {result} = mountInput('databases');

        act(() => result.current.onChange('draft'));
        act(() => history.push('/home/databases?env=other&search=reports'));
        act(() => jest.advanceTimersByTime(200));
        expect(result.current.value).toBe('reports');
        expect(getUrlSearch()).toBe('reports');
        expect(getSaved('databases')).toBe('reports');
    });
});
