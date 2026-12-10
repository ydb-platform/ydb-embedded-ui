import type React from 'react';

import {configureStore} from '@reduxjs/toolkit';
import {fireEvent, screen} from '@testing-library/react';

import queryReducer, {setResultTab} from '../../../../../store/reducers/query/query';
import type {QueryResult} from '../../../../../store/reducers/query/types';
import type {QueryAction} from '../../../../../types/store/query';
import type {QueryAssistantActionProps} from '../../../../../uiFactory/types';
import {configureUIFactory, uiFactory} from '../../../../../uiFactory/uiFactory';
import {renderWithStore} from '../../../../../utils/tests/providers';
import {QueryResultViewer} from '../QueryResultViewer';
import type {SectionID} from '../constants';

jest.mock('../../../../../components/Fullscreen/Fullscreen', () => ({
    Fullscreen: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('../../QuerySettingsBanner/QuerySettingsBanner', () => ({
    QuerySettingsBanner: () => null,
}));
jest.mock('../components/PlanSection/PlanSection', () => ({PlanSection: () => null}));

const originalRenderAction = uiFactory.renderQueryAssistantAction;
const originalResizeObserver = window.ResizeObserver;

const renderAssistantAction = jest.fn<React.ReactNode, [QueryAssistantActionProps]>(() => (
    <button>Analyze the problem (host)</button>
));
const error = {status: 400, data: {message: 'Unexpected token'}};

function renderResult(
    resultType: QueryAction,
    section: SectionID,
    resultError: unknown,
    overrides?: Partial<QueryResult>,
) {
    const store = configureStore({reducer: {query: queryReducer}});
    store.dispatch(setResultTab({queryType: resultType, tabId: section}));
    const result: QueryResult = {
        executionId: 'execution-1',
        type: resultType,
        queryId: 'query-1',
        isLoading: false,
        error: resultError,
        ...overrides,
    };

    renderWithStore(
        <QueryResultViewer
            result={result}
            resultType={resultType}
            database="/Root/db"
            queryText="SELECT 1"
            onCollapseResults={jest.fn()}
            onExpandResults={jest.fn()}
        />,
        {storeConfiguration: {store}},
    );
}

beforeEach(() => {
    renderAssistantAction.mockClear();
    window.ResizeObserver = jest.fn(() => ({
        observe: jest.fn(),
        unobserve: jest.fn(),
        disconnect: jest.fn(),
    }));
    configureUIFactory({renderQueryAssistantAction: renderAssistantAction});
});

afterEach(() => {
    window.ResizeObserver = originalResizeObserver;
    configureUIFactory({renderQueryAssistantAction: originalRenderAction});
});

test('renders the host action below the Query Failed description with the SQL that ran', () => {
    const executedQueryText = 'PRAGMA OrderedColumns;\n\nSELECT 1';
    renderResult('execute', 'query-plan', error, {executedQueryText});

    expect(renderAssistantAction).toHaveBeenCalledTimes(1);
    expect(renderAssistantAction).toHaveBeenCalledWith({
        action: 'analyze-error',
        placement: 'placeholder',
        database: '/Root/db',
        queryText: executedQueryText,
        error,
    });
    expect(renderAssistantAction.mock.calls[0][0].error).toBe(error);

    const description = screen.getByText(
        'An error occurred, please see the Result tab for details',
    );
    const action = screen.getByRole('button', {name: 'Analyze the problem (host)'});
    expect(description.compareDocumentPosition(action)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('does not ask the host for an action on a stopped run', () => {
    renderResult('execute', 'query-plan', {isCancelled: true});

    expect(screen.getByText('Query stopped')).toBeInTheDocument();
    expect(renderAssistantAction).not.toHaveBeenCalled();
});

test('passes the original YDB failure while Result displays editor-relative issue positions', () => {
    const failure = {
        status: 400,
        data: {
            error: {message: 'Invalid query'},
            issues: [{message: 'Unknown column', position: {row: 2, column: 3}}],
        },
    };
    renderResult('execute', 'result', failure, {
        sourcePosition: {lineNumber: 5, column: 2, preparedQueryPrefixLineCount: 1},
        executedQueryText: 'PRAGMA OrderedColumns;\nSELECT missing;',
    });

    expect(screen.getByText('Invalid query')).toBeVisible();
    fireEvent.click(screen.getByRole('button', {name: 'Show details'}));
    expect(screen.getByText('5:4')).toBeVisible();
    expect(renderAssistantAction).toHaveBeenCalledWith({
        action: 'analyze-error',
        placement: 'result-issues',
        database: '/Root/db',
        queryText: 'PRAGMA OrderedColumns;\nSELECT missing;',
        error: failure,
    });
    expect(renderAssistantAction.mock.calls[0][0].error).toBe(failure);
});

test('passes the original HTTP failure and falls back to the editor SQL for older results', () => {
    const failure = {status: 503, statusText: 'Service Unavailable'};
    renderResult('execute', 'result', failure);

    expect(renderAssistantAction).toHaveBeenCalledWith(
        expect.objectContaining({placement: 'result-response', queryText: 'SELECT 1'}),
    );
    expect(renderAssistantAction.mock.calls[0][0].error).toBe(failure);
});

test('uses the issues placement for a root error without nested issues', () => {
    const failure = {error: {message: 'Invalid pragma'}, issues: []};
    renderResult('execute', 'result', failure);

    expect(screen.getByText('Invalid pragma')).toBeVisible();
    expect(screen.queryByRole('button', {name: 'Show details'})).toBeNull();
    expect(renderAssistantAction).toHaveBeenCalledWith(
        expect.objectContaining({placement: 'result-issues', error: failure}),
    );
});

test('does not ask the host for an action for a failed explain run', () => {
    renderResult('explain', 'query-plan', error);

    expect(screen.getByText('Unexpected token')).toBeVisible();
    expect(renderAssistantAction).not.toHaveBeenCalled();
});
