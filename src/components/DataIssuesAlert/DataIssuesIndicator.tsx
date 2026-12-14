import {TriangleExclamation} from '@gravity-ui/icons';
import {Icon, Label, Popover} from '@gravity-ui/uikit';

import {cn} from '../../utils/cn';

import {DataIssuesList} from './DataIssuesAlert';
import type {DataIssuesProps} from './DataIssuesAlert';
import i18n from './i18n';

import './DataIssuesAlert.scss';

const b = cn('ydb-data-issues-alert');

export const DATA_ISSUES_INDICATOR_QA = 'data-issues-indicator';

interface DataIssuesIndicatorProps extends DataIssuesProps {
    /** What the data is, e.g. a table title: tells several indicators of one page apart */
    subject?: string;
    className?: string;
}

/**
 * Compact form of `DataIssuesAlert`: a warning label, the details open in a popover on hover
 * or with Enter when it is focused.
 */
export function DataIssuesIndicator({
    issues,
    problems,
    subject,
    className,
}: DataIssuesIndicatorProps) {
    if (!issues.length) {
        return null;
    }

    const title = i18n('title_data-issues');

    // Label does not pass the popover handlers to its element, so the trigger is a wrapper around it
    return (
        <Popover
            placement={['bottom-start', 'top-start']}
            className={b('popover')}
            content={<DataIssuesList issues={issues} problems={problems} />}
        >
            <span
                role="button"
                tabIndex={0}
                aria-label={subject ? i18n('context_data-issues-of', {title, subject}) : undefined}
                className={b('indicator', className)}
                data-qa={DATA_ISSUES_INDICATOR_QA}
            >
                <Label
                    theme="warning"
                    size="m"
                    interactive
                    icon={<Icon data={TriangleExclamation} size={14} />}
                >
                    {title}
                </Label>
            </span>
        </Popover>
    );
}
