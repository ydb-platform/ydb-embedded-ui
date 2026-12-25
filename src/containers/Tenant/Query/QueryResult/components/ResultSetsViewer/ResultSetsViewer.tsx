import React from 'react';

import type {Settings} from '@gravity-ui/react-data-table';
import {Flex, Label, Tab, TabList, TabProvider, Text} from '@gravity-ui/uikit';

import {QueryResultTable} from '../../../../../../components/QueryResultTable';
import type {ParsedResultSet} from '../../../../../../types/store/query';
import {cn} from '../../../../../../utils/cn';
import {configuredNumeral} from '../../../../../../utils/numeral';
import i18n from '../../i18n';

import './ResultSetsViewer.scss';

const b = cn('ydb-query-result-sets-viewer');

interface ResultSetsViewerProps {
    resultSets?: ParsedResultSet[];
    selectedResultSet: number;
    rowsPerSecond?: number;
    errorView?: React.ReactNode;
    tableSettings?: Partial<Settings>;
    setSelectedResultSet: (resultSet: number) => void;
}

export function ResultSetsViewer(props: ResultSetsViewerProps) {
    const {selectedResultSet, setSelectedResultSet, resultSets} = props;

    const scrollRef = React.useRef<HTMLDivElement>(null);

    const currentResult = resultSets?.[selectedResultSet];

    const renderTabs = () => {
        return (
            <TabProvider value={String(selectedResultSet)}>
                <TabList className={b('tabs')} size="l">
                    {resultSets?.map((resultSet, index) => (
                        <Tab
                            key={index}
                            value={String(index)}
                            onClick={() => setSelectedResultSet(index)}
                        >
                            <Flex gap={2} alignItems="center">
                                <Text>{`Result #${index + 1}${resultSet.truncated ? '(T)' : ''}`}</Text>
                                <Text color="secondary">{resultSet.result?.length || 0}</Text>
                            </Flex>
                        </Tab>
                    ))}
                </TabList>
            </TabProvider>
        );
    };

    const renderSingleResult = () => {
        const result = resultSets?.[0];
        return (
            <Flex gap={2} alignItems="center" className={b('title')}>
                <Text>{result?.truncated ? i18n('title.truncated') : i18n('title.result')}</Text>
                <Text color="secondary">
                    {configuredNumeral(result?.result?.length || 0).format('0,0')}
                </Text>
                {props.rowsPerSecond === undefined ? null : (
                    <Label size="xs" className={b('throughput')}>
                        <Text variant="body-1">
                            {i18n('value_rows-per-second', {
                                value: configuredNumeral(props.rowsPerSecond).format('0.[00]a'),
                            })}
                        </Text>
                    </Label>
                )}
            </Flex>
        );
    };

    const renderResults = () => {
        if (!resultSets?.length) {
            return null;
        }
        return resultSets.length > 1 ? renderTabs() : renderSingleResult();
    };

    return (
        <div className={b('result-wrapper')}>
            {props.errorView}
            {renderResults()}
            {currentResult ? (
                <div className={b('result', {partial: Boolean(props.errorView)})} ref={scrollRef}>
                    <QueryResultTable
                        settings={props.tableSettings}
                        data={currentResult.result}
                        columns={currentResult.columns}
                    />
                </div>
            ) : null}
        </div>
    );
}
