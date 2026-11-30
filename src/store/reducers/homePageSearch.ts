import {createSlice} from '@reduxjs/toolkit';
import type {PayloadAction} from '@reduxjs/toolkit';

export type HomePageList = 'clusters' | 'databases';

type HomePageSearchState = Record<HomePageList, string>;

const initialState: HomePageSearchState = {
    clusters: '',
    databases: '',
};

const slice = createSlice({
    name: 'homePageSearch',
    initialState,
    reducers: {
        setHomePageSearch: (
            state,
            action: PayloadAction<{list: HomePageList; search: string}>,
        ) => ({
            ...state,
            [action.payload.list]: action.payload.search,
        }),
    },
    selectors: {
        selectHomePageSearch: (state, list: HomePageList) => state[list],
    },
});

export default slice.reducer;
export const {setHomePageSearch} = slice.actions;
export const {selectHomePageSearch} = slice.selectors;
