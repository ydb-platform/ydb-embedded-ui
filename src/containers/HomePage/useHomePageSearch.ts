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
    const savedSearchRef = React.useRef(savedSearch);
    savedSearchRef.current = savedSearch;

    const [searchFromQuery, setSearchParam] = useQueryParam('search', StringParam);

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
            setSearchParam(saved, 'replaceIn');
        }
        setRestoredSearch(undefined);
    }, [list, searchFromQuery, dispatch, setSearchParam]);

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
        search: restoredSearch ?? searchFromQuery ?? '',
        handleSearchChange,
    };
}
