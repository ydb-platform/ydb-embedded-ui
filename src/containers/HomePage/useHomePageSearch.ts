import React from 'react';

import {StringParam, useQueryParam} from 'use-query-params';

import type {HomePageList} from '../../store/reducers/homePageSearch';
import {selectHomePageSearch, setHomePageSearch} from '../../store/reducers/homePageSearch';
import {useTypedDispatch, useTypedSelector} from '../../utils/hooks';

/**
 * Search of a list, synced with the `search` query param.
 *
 * With `list` the search is also kept in the store: each home page list has its own search,
 * that survives switching tabs and leaving the page.
 */
export function useHomePageSearch(list?: HomePageList) {
    const dispatch = useTypedDispatch();
    const savedSearch = useTypedSelector((state) =>
        list ? selectHomePageSearch(state, list) : '',
    );

    const [searchFromQuery, setSearchParam] = useQueryParam('search', StringParam);

    // The URL wins: a link with a search opens that search.
    // Without it the search from the previous visit is put back
    const initialSearch = React.useRef({fromQuery: searchFromQuery, saved: savedSearch});
    React.useEffect(() => {
        if (!list) {
            return;
        }
        const {fromQuery, saved} = initialSearch.current;
        if (fromQuery) {
            dispatch(setHomePageSearch({list, search: fromQuery}));
        } else if (saved) {
            setSearchParam(saved, 'replaceIn');
        }
    }, [list, dispatch, setSearchParam]);

    const handleSearchChange = React.useCallback(
        (value: string) => {
            setSearchParam(value || undefined, 'replaceIn');
            if (list) {
                dispatch(setHomePageSearch({list, search: value}));
            }
        },
        [list, dispatch, setSearchParam],
    );

    return {
        // The saved search applies from the first render, before it reaches the URL
        search: searchFromQuery || savedSearch,
        handleSearchChange,
    };
}
