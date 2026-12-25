import type React from 'react';

import {Avatar, Flex, Text} from '@gravity-ui/uikit';
import type {AvatarSize, TextProps} from '@gravity-ui/uikit';

import {cn} from '../../utils/cn';

export const block = cn('ydb-subject-with-avatar');

import './SubjectWithAvatar.scss';

interface SubjectProps {
    subject: string;
    title?: string;
    avatar?: React.ReactNode;
    avatarSize?: AvatarSize;
    textVariant?: TextProps['variant'];
    renderIcon?: () => React.ReactNode;
}

export function SubjectWithAvatar({
    subject,
    title,
    avatar,
    avatarSize,
    textVariant = 'body-2',
    renderIcon,
}: SubjectProps) {
    return (
        <Flex gap={2} alignItems="center">
            <div className={block('avatar-wrapper')}>
                {avatar ?? (
                    <Avatar size={avatarSize} theme="brand" text={subject} title={subject} />
                )}
                {renderIcon?.()}
            </div>
            <Flex direction="column" overflow="hidden">
                <Text variant={textVariant} className={block('subject')}>
                    {subject}
                </Text>
                {title && (
                    <Text variant={textVariant} color="secondary">
                        {title}
                    </Text>
                )}
            </Flex>
        </Flex>
    );
}
