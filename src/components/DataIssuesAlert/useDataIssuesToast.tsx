import React from 'react';

import {ChevronDown, ChevronUp} from '@gravity-ui/icons';
import {Button, ClipboardButton, Flex, Icon, Text} from '@gravity-ui/uikit';
import {v4 as uuidv4} from 'uuid';

import {cn} from '../../utils/cn';
import createToast, {toaster} from '../../utils/createToast';
import type {TableDataIssues} from '../../utils/dataIssues/useTableDataIssues';

import {DATA_ISSUE_MESSAGES} from './DataIssuesAlert';
import i18n from './i18n';

import './DataIssuesToast.scss';

const b = cn('ydb-data-issues-toast');

function DataIssuesToastContent({message, codes}: {message: string; codes: string}) {
    const [expanded, setExpanded] = React.useState(false);

    return (
        <Flex
            direction="column"
            gap={3}
            alignItems="flex-start"
            className={b('content')}
            qa="data-issues-toast"
        >
            <Text variant="body-2" color="complementary" role="status" className={b('message')}>
                {message}
            </Text>
            {codes && (
                <Button size="l" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                    {i18n('action_technical-details')}
                    <Icon data={expanded ? ChevronUp : ChevronDown} size={16} />
                </Button>
            )}
            {codes && expanded && (
                <Flex className={b('details')} gap={2} alignItems="flex-start">
                    <Text variant="code-1" className={b('codes')} qa="data-issues-codes">
                        {codes}
                    </Text>
                    <ClipboardButton size="s" view="flat-secondary" text={codes} />
                </Flex>
            )}
        </Flex>
    );
}

interface DataIssuesToastOptions extends Pick<TableDataIssues, 'issues' | 'problems'> {
    database: string | undefined;
}

export function useDataIssuesToast({issues, problems, database}: DataIssuesToastOptions) {
    const name = React.useRef<string>();
    // Keep the highest-priority warning and any dropped operations missing from the server codes.
    const message = issues
        .filter((issue, index) => {
            const operationDropped =
                issue === 'filter-not-applied' ||
                issue === 'sort-not-applied' ||
                issue === 'group-not-applied';
            return index === 0 || (operationDropped && !problems.includes(issue));
        })
        .map((issue) =>
            issue === 'list-incomplete' ? i18n('alert_rows-missing') : DATA_ISSUE_MESSAGES[issue](),
        )
        .join('\n');
    // Polling can return the same codes in a different order after the toast was dismissed.
    const codes = [...problems].sort().join('\n');

    React.useEffect(() => {
        if (!message) {
            if (name.current) {
                toaster.remove(name.current);
                name.current = undefined;
            }
            return;
        }

        const content = <DataIssuesToastContent key={database} message={message} codes={codes} />;
        if (name.current && toaster.has(name.current)) {
            toaster.update(name.current, {content});
        } else {
            name.current = `data-issues-${uuidv4()}`;
            createToast({
                name: name.current,
                theme: 'warning',
                title: i18n('title_data-warnings'),
                className: b(),
                content,
            });
        }
    }, [message, codes, database]);

    React.useEffect(
        () => () => {
            if (name.current) {
                toaster.remove(name.current);
            }
        },
        [],
    );
}
