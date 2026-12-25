import type React from 'react';

import type {AsideHeaderItem} from '@gravity-ui/navigation';

import {useComponent} from '../../components/ComponentsProvider/ComponentsProvider';
import {cn} from '../../utils/cn';
import {isModifiedClickEvent} from '../../utils/events';
import {useUser} from '../../utils/hooks/useWhoami';
import {useTenantNavigation} from '../Tenant/TenantNavigation/useTenantNavigation';
import {UserSettings} from '../UserSettings/UserSettings';
import type {YDBEmbeddedUISettings} from '../UserSettings/settings';

import {YdbInternalUser} from './YdbInternalUser/YdbInternalUser';
import i18n from './i18n';

import './Navigation.scss';

const b = cn('ydb-navigation-wrapper');

interface NavigationProps {
    userSettings: YDBEmbeddedUISettings;
    children: React.ReactNode;
}

export function Navigation({children, userSettings}: NavigationProps) {
    const AsideNavigation = useComponent('AsideNavigation');

    const tenantNavigationItems = useTenantNavigation();
    const ydbUser = useUser();

    const menuItems = tenantNavigationItems?.map<AsideHeaderItem>((item) => {
        // makeItem renders the inner element as <a href={item.href}> when `href`
        // is set, which gives us real link semantics for free (hover preview,
        // cmd+click → open in new tab, copy link address, right-click menu).
        // The onItemClick handler still fires on every primary click and lets us
        // do the in-app navigation (query-param update) without a full reload.
        // For modifier/middle-clicks we bail out so the browser handles the
        // anchor natively without our SPA handler also switching the current page.
        const handleItemClick = (
            _menuItem: AsideHeaderItem,
            _collapsed: boolean,
            event: React.MouseEvent<HTMLElement>,
        ) => {
            if (item.disabled) {
                event.preventDefault();
                return;
            }
            if (isModifiedClickEvent(event)) {
                return;
            }
            event.preventDefault();
            item.onForward();
        };

        return {
            id: item.id,
            title: item.title,
            icon: item.icon,
            current: item.current,
            href: item.disabled ? undefined : item.path,
            onItemClick: handleItemClick,
            tooltipText: item.disabled ? i18n('description_runtime-unavailable') : item.title,
            itemWrapper: (params, makeItem, options) => {
                const baseCnParams = {
                    compact: options.compact,
                    expanded: !options.compact,
                    database: item.id === 'database',
                    diagnostics: item.id === 'diagnostics',
                    query: item.id === 'query',
                };

                const buttonCnParams = {
                    ...baseCnParams,
                    active: item.current,
                    disabled: item.disabled,
                };

                return (
                    <span className={b('nav-item-wrapper')}>
                        <span className={b('nav-item-bg', baseCnParams)}>
                            <span className={b('button-wrapper', buttonCnParams)}>
                                {makeItem(params)}
                            </span>
                        </span>
                    </span>
                );
            },
        };
    });

    return (
        <AsideNavigation
            settings={<UserSettings settings={userSettings} />}
            ydbInternalUser={<YdbInternalUser user={ydbUser} />}
            user={ydbUser ? {login: ydbUser.login, isSso: ydbUser.isSso} : undefined}
            menuItems={menuItems}
            content={children}
            className={b()}
        />
    );
}
