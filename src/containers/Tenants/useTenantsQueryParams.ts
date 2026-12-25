import React from 'react';

import {BooleanParam, useQueryParams} from 'use-query-params';

import {useHomePageSearch} from '../HomePage/useHomePageSearch';

export function useTenantsQueryParams() {
    const [{withProblems}, setQueryParams] = useQueryParams({
        withProblems: BooleanParam,
    });
    const {search, handleSearchChange} = useHomePageSearch();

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
