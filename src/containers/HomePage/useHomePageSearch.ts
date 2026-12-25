import React from 'react';

import {useHistory, useLocation} from 'react-router-dom';
import {StringParam, useQueryParams} from 'use-query-params';

import type {HomePageList} from '../../store/reducers/homePageSearch';
import {selectHomePageSearch, setHomePageSearch} from '../../store/reducers/homePageSearch';
import {useDebouncedValue} from '../../utils/hooks/useDebouncedValue';
import {useEventHandler} from '../../utils/hooks/useEventHandler';
import {useTypedDispatch} from '../../utils/hooks/useTypedDispatch';
import {useTypedSelector} from '../../utils/hooks/useTypedSelector';

/**
 * Search of a list, synced with the `search` query param.
 *
 * With `list` the search is also kept in the store: each home page list has its own search,
 * that survives switching tabs and leaving the page.
 */
export function useHomePageSearch(list?: HomePageList) {
    const [{search: searchFromQuery}, setQueryParams] = useQueryParams({search: StringParam});
    const {search, saveSearch} = useRememberedSearch(list, searchFromQuery, setQueryParams);

    const handleSearchChange = React.useCallback(
        (value: string) => {
            setQueryParams({search: value || undefined}, 'replaceIn');
            saveSearch(value);
        },
        [saveSearch, setQueryParams],
    );

    return {search, handleSearchChange};
}

// Each list owns its query parameters and can change several filters in one history update.
export function useRememberedSearch(
    list: HomePageList | undefined,
    searchFromQuery: string | null | undefined,
    setQueryParams: (changes: {search: string}, mode: 'replaceIn') => void,
) {
    const dispatch = useTypedDispatch();
    const savedSearch = useTypedSelector((state) =>
        list ? selectHomePageSearch(state, list) : '',
    );
    const savedSearchRef = React.useRef(savedSearch);
    savedSearchRef.current = savedSearch;

    // The saved search to show until the effect below puts it to the URL
    const [restoredSearch, setRestoredSearch] = React.useState(
        searchFromQuery ? undefined : savedSearch || undefined,
    );

    // Runs on mount and on every change of the search in the URL, including back and forward
    React.useEffect(() => {
        if (!list) {
            return;
        }
        const saved = savedSearchRef.current;
        if (searchFromQuery) {
            // The URL wins: a link with a search opens that search
            if (searchFromQuery !== saved) {
                dispatch(setHomePageSearch({list, search: searchFromQuery}));
            }
        } else if (saved) {
            // Without a search in the URL the saved one is put back
            setQueryParams({search: saved}, 'replaceIn');
        }
        setRestoredSearch(undefined);
    }, [list, searchFromQuery, dispatch, setQueryParams]);

    const saveSearch = React.useCallback(
        (search: string) => {
            if (list) {
                dispatch(setHomePageSearch({list, search}));
            }
        },
        [list, dispatch],
    );

    return {search: restoredSearch ?? searchFromQuery ?? '', saveSearch};
}

// Keep keystrokes local to the input. If the list is left before the debounce
// expires, remember the draft without changing the URL of the next page.
export function useHomePageSearchInput(
    list: HomePageList,
    search: string,
    onChange: (value: string) => void,
    resetVersion?: number,
) {
    const dispatch = useTypedDispatch();
    const history = useHistory();
    const {pathname} = useLocation();
    const commitSearch = useEventHandler((next: string) => {
        // Compare with the latest applied search. An unchanged edit must not reset newer input.
        if (next !== search) {
            onChange(next);
        }
    });
    const [value, update] = useDebouncedValue<string>({
        value: search,
        onUpdate: commitSearch,
        resetVersion,
    });
    const savePendingSearch = useEventHandler(() => {
        // Switching environments remounts this input on the same path. Discard its draft.
        if (value !== search && history.location.pathname !== pathname) {
            dispatch(setHomePageSearch({list, search: value}));
        }
    });
    React.useEffect(() => savePendingSearch, [savePendingSearch]);

    return {value, onChange: update};
}
