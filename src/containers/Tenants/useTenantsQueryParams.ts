import React from 'react';

import {BooleanParam, useQueryParams} from 'use-query-params';

import {useHomePageSearch} from '../HomePage/useHomePageSearch';

interface UseTenantsQueryParamsOptions {
    /** Keep the search in the store, so that it survives leaving the page */
    persistSearch?: boolean;
}

export function useTenantsQueryParams({persistSearch = false}: UseTenantsQueryParamsOptions = {}) {
    const [{withProblems}, setQueryParams] = useQueryParams({
        withProblems: BooleanParam,
    });
    const {search, handleSearchChange} = useHomePageSearch(persistSearch ? 'databases' : undefined);

    const handleWithProblemsChange = React.useCallback(
        (value: boolean) => {
            setQueryParams({withProblems: value || undefined}, 'replaceIn');
        },
        [setQueryParams],
    );

    return {
        withProblems: Boolean(withProblems),
        search,

        handleWithProblemsChange,
        handleSearchChange,
    };
}
