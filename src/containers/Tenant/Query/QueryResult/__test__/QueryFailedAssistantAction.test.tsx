import type React from 'react';

import {fireEvent, render, screen} from '@testing-library/react';

import type {QueryResult} from '../../../../../store/reducers/query/types';
import type {QueryAction} from '../../../../../types/store/query';
import type {QueryAssistantActionProps} from '../../../../../uiFactory/types';
import {configureUIFactory, uiFactory} from '../../../../../uiFactory/uiFactory';
import {QueryResultViewer} from '../QueryResultViewer';

const mockState = {
    query: {activeTabId: undefined, tabsById: {}, selectedResultTab: {} as Record<string, string>},
};

jest.mock('../../../../../components/Fullscreen/Fullscreen', () => ({
    Fullscreen: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('../../../../../utils/hooks', () => ({
    useTypedDispatch: () => jest.fn(),
    useTypedSelector: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));
jest.mock('../../../../../utils/illustrations', () => ({
    getIllustration: () => () => null,
}));
jest.mock('../../QuerySettingsBanner/QuerySettingsBanner', () => ({
    QuerySettingsBanner: () => null,
}));
jest.mock('../../QueryStoppedBanner/QueryStoppedBanner', () => ({
    QueryStoppedBanner: () => null,
}));
jest.mock('../components/PlanSection/PlanSection', () => ({PlanSection: () => null}));
jest.mock('../components/TraceButton/TraceButton', () => ({TraceButton: () => null}));

const originalRenderAction = uiFactory.renderQueryAssistantAction;
const originalResizeObserver = window.ResizeObserver;

const renderAssistantAction = jest.fn<React.ReactNode, [QueryAssistantActionProps]>(() => (
    <button>Analyze the problem (host)</button>
));
const error = {status: 400, data: {message: 'Unexpected token'}};

function renderResult(
    resultType: QueryAction,
    section: string,
    resultError?: unknown,
    overrides?: Partial<QueryResult>,
) {
    mockState.query.selectedResultTab = {[resultType]: section};
    const result: QueryResult = {
        executionId: 'execution-1',
        type: resultType,
        queryId: 'query-1',
        isLoading: false,
        error: resultError,
        ...overrides,
    };

    return render(
        <QueryResultViewer
            result={result}
            resultType={resultType}
            database="/Root/db"
            queryText="SELECT 1"
            onCollapseResults={jest.fn()}
            onExpandResults={jest.fn()}
        />,
    );
}

beforeEach(() => {
    renderAssistantAction.mockClear();
    window.ResizeObserver = jest.fn(() => ({
        observe: jest.fn(),
        unobserve: jest.fn(),
        disconnect: jest.fn(),
    })) as unknown as typeof ResizeObserver;
    configureUIFactory({renderQueryAssistantAction: renderAssistantAction});
});

afterEach(() => {
    window.ResizeObserver = originalResizeObserver;
    configureUIFactory({renderQueryAssistantAction: originalRenderAction});
    expect(uiFactory.renderQueryAssistantAction).toBe(originalRenderAction);
});

test('renders the host action under the description for a failed run on a non-Result section', () => {
    renderResult('execute', 'query-plan', error);

    expect(renderAssistantAction).toHaveBeenCalledTimes(1);
    expect(renderAssistantAction).toHaveBeenCalledWith({
        action: 'analyze-error',
        placement: 'placeholder',
        database: '/Root/db',
        queryText: 'SELECT 1',
        error,
    });
    expect(renderAssistantAction.mock.calls[0][0].error).toBe(error);

    const description = screen.getByText(
        'An error occurred, please see the Result tab for details',
    );
    const action = screen.getByRole('button', {name: 'Analyze the problem (host)'});
    const documentOrder = Array.from(document.body.querySelectorAll('*'));
    expect(documentOrder.indexOf(description)).toBeLessThan(documentOrder.indexOf(action));
});

test('passes the text of the failed run as executed, with pragmas', () => {
    renderResult('execute', 'query-plan', error, {
        executedQueryText: 'PRAGMA OrderedColumns;\n\nSELECT 1',
    });

    expect(renderAssistantAction).toHaveBeenCalledWith(
        expect.objectContaining({queryText: 'PRAGMA OrderedColumns;\n\nSELECT 1'}),
    );
});

test('keeps the failed view unchanged when the host registers no action', () => {
    configureUIFactory({renderQueryAssistantAction: undefined});

    renderResult('execute', 'query-plan', error);

    expect(screen.getByText('Query Failed')).toBeInTheDocument();
    expect(screen.queryByRole('button', {name: /Analyze the problem/})).toBeNull();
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

test('puts the action in the existing technical error and passes the original response', () => {
    const failure = {status: 503, statusText: 'Service Unavailable'};
    const {container} = renderResult('execute', 'result', failure);

    const response = container.querySelector('.ydb-response-error');
    expect(response).toHaveTextContent('503');
    expect(response).toContainElement(
        screen.getByRole('button', {name: 'Analyze the problem (host)'}),
    );
    expect(renderAssistantAction).toHaveBeenCalledWith(
        expect.objectContaining({placement: 'result-response'}),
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
