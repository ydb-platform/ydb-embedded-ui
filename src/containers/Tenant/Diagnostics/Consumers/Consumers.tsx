import React from 'react';

import escapeRegExp from 'lodash/escapeRegExp';

import {ResponseError} from '../../../../components/Errors/ResponseError';
import {Loader} from '../../../../components/Loader';
import {ResizeableDataTable} from '../../../../components/ResizeableDataTable/ResizeableDataTable';
import {Search} from '../../../../components/Search';
import type {TopicParams} from '../../../../store/reducers/topic/topic';
import {
    selectPreparedConsumersData,
    selectPreparedTopicStats,
} from '../../../../store/reducers/topic/topic';
import {useTopic} from '../../../../store/reducers/topic/useTopic';
import type {EPathType} from '../../../../types/api/schema';
import {cn} from '../../../../utils/cn';
import {DEFAULT_TABLE_SETTINGS} from '../../../../utils/constants';
import {useAutoRefreshInterval} from '../../../../utils/hooks';
import {isCdcStreamEntityType} from '../../utils/schema';

import {ConsumersTopicStats} from './TopicStats';
import {CONSUMERS_COLUMNS_WIDTH_LS_KEY, columns} from './columns';
import i18n from './i18n';

import './Consumers.scss';

const b = cn('ydb-diagnostics-consumers');

interface ConsumersProps extends TopicParams {
    type?: EPathType;
}

export const Consumers = ({type, ...params}: ConsumersProps) => {
    const isCdcStream = isCdcStreamEntityType(type);

    const [searchValue, setSearchValue] = React.useState('');

    const [pollingInterval] = useAutoRefreshInterval();
    const {currentData, isLoading, error} = useTopic(params, {pollingInterval});
    const consumers = selectPreparedConsumersData(currentData);
    const topic = selectPreparedTopicStats(currentData);

    const dataToRender = React.useMemo(() => {
        if (!consumers) {
            return [];
        }

        const searchRe = new RegExp(escapeRegExp(searchValue.trim()), 'i');

        return consumers.filter((consumer) => {
            return searchRe.test(String(consumer.name));
        });
    }, [consumers, searchValue]);

    const handleSearchChange = (value: string) => {
        setSearchValue(value);
    };

    if (isLoading) {
        return <Loader size="m" />;
    }

    if (!error && (!consumers || !consumers.length)) {
        return <div>{i18n(`noConsumersMessage.${isCdcStream ? 'stream' : 'topic'}`)}</div>;
    }

    return (
        <div className={b()}>
            <div className={b('controls')}>
                <Search
                    onChange={handleSearchChange}
                    placeholder={i18n('controls.search')}
                    className={b('search')}
                    value={searchValue}
                />
                {topic && <ConsumersTopicStats data={topic} />}
            </div>
            {error ? <ResponseError error={error} /> : null}
            {consumers ? (
                <div className={b('table-wrapper')}>
                    <div className={b('table-content')}>
                        <ResizeableDataTable
                            columnsWidthLSKey={CONSUMERS_COLUMNS_WIDTH_LS_KEY}
                            wrapperClassName={b('table')}
                            data={dataToRender}
                            columns={columns}
                            settings={DEFAULT_TABLE_SETTINGS}
                            emptyDataMessage={i18n('table.emptyDataMessage')}
                        />
                    </div>
                </div>
            ) : null}
        </div>
    );
};
