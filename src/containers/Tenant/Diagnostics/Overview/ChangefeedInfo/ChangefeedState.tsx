import {ArrowsRotateRight, Check, Xmark} from '@gravity-ui/icons';
import type {HelpMarkProps, IconData, LabelProps} from '@gravity-ui/uikit';
import {Flex, HelpMark, Icon, Label} from '@gravity-ui/uikit';

import {LabelWithHelpMark} from '../../../../../components/LabelWithHelpMark/LabelWithHelpMark';
import {ECdcStreamState} from '../../../../../types/api/schema';
import {cn} from '../../../../../utils/cn';

import i18n from './i18n';

import './ChangefeedInfo.scss';

const b = cn('ydb-diagnostics-changefeed-info');

interface KnownStateView {
    theme: LabelProps['theme'];
    icon: IconData;
    title: string;
    description: string;
}

function getKnownStateView(state?: string): KnownStateView | undefined {
    // Newer backends may return states that this UI version does not know yet
    switch (state) {
        case ECdcStreamState.ECdcStreamStateScan:
            return {
                theme: 'info',
                icon: ArrowsRotateRight,
                title: i18n('value_state-scanning'),
                description: i18n('description_state-scanning'),
            };
        case ECdcStreamState.ECdcStreamStateReady:
            return {
                theme: 'success',
                icon: Check,
                title: i18n('value_state-ready'),
                description: i18n('description_state-ready'),
            };
        case ECdcStreamState.ECdcStreamStateDisabled:
            return {
                theme: 'normal',
                icon: Xmark,
                title: i18n('value_state-disabled'),
                description: i18n('description_state-disabled'),
            };
        default:
            return undefined;
    }
}

const popoverProps: HelpMarkProps['popoverProps'] = {placement: ['right', 'bottom']};
// The leading question mark would otherwise open the popover over the label text
const unknownPopoverProps: HelpMarkProps['popoverProps'] = {
    placement: ['bottom-start', 'top-start'],
};

interface ChangefeedStateProps {
    state?: string;
}

export function ChangefeedState({state}: ChangefeedStateProps) {
    const view = getKnownStateView(state);

    if (!view) {
        // The question mark is both the state icon and the tooltip trigger
        return (
            <Label theme="normal" qa="changefeed-state">
                <Flex alignItems="center" gap="1" wrap="nowrap">
                    <HelpMark
                        iconSize="s"
                        aria-label={i18n('action_state-description')}
                        className={b('state-help')}
                        popoverProps={unknownPopoverProps}
                    >
                        <div className={b('state-description')}>
                            {i18n('description_state-unknown')}
                        </div>
                    </HelpMark>
                    {i18n('value_state-unknown')}
                </Flex>
            </Label>
        );
    }

    return (
        <LabelWithHelpMark
            theme={view.theme}
            icon={<Icon data={view.icon} size={14} />}
            help={<div className={b('state-description')}>{view.description}</div>}
            helpMarkProps={{
                'aria-label': i18n('action_state-description'),
                className: b('state-help'),
                popoverProps,
            }}
            qa="changefeed-state"
        >
            {view.title}
        </LabelWithHelpMark>
    );
}
