import React from 'react';

import {Search} from '../../components/Search';
import {useTableSearch} from '../../components/TableKeyboardNavigation/TableKeyboardNavigation';
import type {HomePageList} from '../../store/reducers/homePageSearch';

import {useHomePageSearchInput} from './useHomePageSearch';

interface HomePageSearchProps
    extends Pick<
        React.ComponentProps<typeof Search>,
        'onChange' | 'placeholder' | 'className' | 'endContent'
    > {
    list: HomePageList;
    value: string;
    resetVersion?: number;
}

export function HomePageSearch({
    list,
    value,
    onChange,
    resetVersion,
    ...props
}: HomePageSearchProps) {
    const input = useHomePageSearchInput(list, value, onChange, resetVersion);
    // Keyboard selection follows the applied search while the input holds a local draft.
    const inputRef = React.useRef<HTMLInputElement>(null);
    useTableSearch(inputRef, true, value);
    return <Search inputRef={inputRef} debounce={0} {...props} {...input} />;
}
