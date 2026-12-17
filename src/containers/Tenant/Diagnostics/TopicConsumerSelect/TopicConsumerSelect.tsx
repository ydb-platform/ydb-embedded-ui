import React from 'react';

import type {SelectOption} from '@gravity-ui/uikit';
import {Select, Text} from '@gravity-ui/uikit';

import i18n from './i18n';

interface TopicConsumerSelectProps {
    consumers?: string[];
    value?: string;
    onChange: (consumer?: string) => void;
    disabled?: boolean;
}

function renderOption(option: SelectOption) {
    return <Text color={option.value ? undefined : 'hint'}>{option.content}</Text>;
}

export function TopicConsumerSelect({
    consumers,
    value,
    onChange,
    disabled,
}: TopicConsumerSelectProps) {
    const options = React.useMemo(
        () => [
            {value: '', content: i18n('value_no-consumer')},
            ...(consumers ?? []).map((name) => ({value: name, content: name})),
        ],
        [consumers],
    );

    return (
        <Select
            width={220}
            label={i18n('field_consumer')}
            aria-label={i18n('field_consumer')}
            options={options}
            value={[value || '']}
            onUpdate={([name]) => onChange(name || undefined)}
            filterable={consumers && consumers.length > 5}
            disabled={disabled || !consumers?.length}
            renderOption={renderOption}
            renderSelectedOption={renderOption}
        />
    );
}
