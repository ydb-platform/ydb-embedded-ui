import React from 'react';

import {ClipboardButton, Flex, Text} from '@gravity-ui/uikit';

import SplitPane from '../../../components/SplitPane';
import type {EPathType} from '../../../types/api/schema';
import {
    DEFAULT_IS_TENANT_COMMON_INFO_COLLAPSED,
    DEFAULT_SIZE_TENANT_SUMMARY_KEY,
} from '../../../utils/constants';
import {useTypedDispatch} from '../../../utils/hooks';
import {useSetting} from '../../../utils/hooks/useSetting';
import {SchemaViewer} from '../Schema/SchemaViewer/SchemaViewer';
import {useCurrentSchema} from '../TenantContext';
import {useTenantPageChange} from '../TenantNavigation/useTenantNavigation';
import {useTenantQueryParams} from '../useTenantQueryParams';
import {getSummaryControls} from '../utils/controls';
import {
    PaneVisibilityActionTypes,
    PaneVisibilityToggleButtons,
    paneVisibilityToggleReducer,
} from '../utils/paneVisibilityToggleHelpers';
import {isTableType} from '../utils/schema';

import {ObjectTree} from './ObjectTree';
import {SchemaActions} from './SchemaActions';
import {RefreshTreeButton} from './SchemaTree/RefreshTreeButton';
import i18n from './i18n';
import {b} from './shared';
import {transformPath} from './transformPath';

import './ObjectSummary.scss';

interface ObjectSummaryProps {
    onCollapseSummary: VoidFunction;
    onExpandSummary: VoidFunction;
    isCollapsed: boolean;
    type: EPathType | undefined;
    typeLabel?: string;
}

const INFO_PANEL_MIN_SIZES = [200, 52];
const HIDDEN_INFO_PANEL_SIZES = [100, 0];
const HIDDEN_INFO_PANEL_MIN_SIZES = [0, 0];

export function ObjectSummary({
    onCollapseSummary,
    onExpandSummary,
    isCollapsed,
    type,
    typeLabel,
}: ObjectSummaryProps) {
    const {path, database, databaseFullPath} = useCurrentSchema();
    const dispatch = useTypedDispatch();
    const {handleSchemaChange} = useTenantQueryParams();
    const [isCommonInfoCollapsed, setIsCommonInfoCollapsed] = useSetting<boolean>(
        DEFAULT_IS_TENANT_COMMON_INFO_COLLAPSED,
        false,
    );

    const [commonInfoVisibilityState, dispatchCommonInfoVisibilityState] = React.useReducer(
        paneVisibilityToggleReducer,
        undefined,
        () => ({
            triggerExpand: false,
            triggerCollapse: false,
            collapsed: isCommonInfoCollapsed,
        }),
    );

    const showInfoPanel = isTableType(type);

    const handleTenantPageChange = useTenantPageChange();

    const onCollapseInfoHandler = () => {
        setIsCommonInfoCollapsed(true);
        dispatchCommonInfoVisibilityState(PaneVisibilityActionTypes.triggerCollapse);
    };
    const onExpandInfoHandler = () => {
        setIsCommonInfoCollapsed(false);
        dispatchCommonInfoVisibilityState(PaneVisibilityActionTypes.triggerExpand);
    };

    const onSplitStartDragAdditional = () => {
        setIsCommonInfoCollapsed(false);
        dispatchCommonInfoVisibilityState(PaneVisibilityActionTypes.clear);
    };

    const relativePath = transformPath(path, databaseFullPath);

    const renderCommonInfoControls = () => {
        return (
            <React.Fragment>
                {getSummaryControls(
                    dispatch,
                    {setActivePath: handleSchemaChange, setTenantPage: handleTenantPageChange},
                    'm',
                )(path, 'preview')}
                <ClipboardButton
                    text={relativePath}
                    view="flat-secondary"
                    title={i18n('action_copySchemaPath')}
                />
                <PaneVisibilityToggleButtons
                    collapseLabel={i18n('action_collapse-object-details')}
                    expandLabel={i18n('action_expand-object-details')}
                    onCollapse={onCollapseInfoHandler}
                    onExpand={onExpandInfoHandler}
                    isCollapsed={commonInfoVisibilityState.collapsed}
                    initialDirection="bottom"
                />
            </React.Fragment>
        );
    };

    return (
        <div className={b()}>
            <div className={b({hidden: isCollapsed})}>
                <SplitPane
                    direction="vertical"
                    defaultSizePaneKey={DEFAULT_SIZE_TENANT_SUMMARY_KEY}
                    onSplitStartDragAdditional={onSplitStartDragAdditional}
                    triggerCollapse={commonInfoVisibilityState.triggerCollapse}
                    triggerExpand={commonInfoVisibilityState.triggerExpand}
                    sizes={showInfoPanel ? undefined : HIDDEN_INFO_PANEL_SIZES}
                    minSize={showInfoPanel ? INFO_PANEL_MIN_SIZES : HIDDEN_INFO_PANEL_MIN_SIZES}
                    collapsedSizes={HIDDEN_INFO_PANEL_SIZES}
                    gutterSize={showInfoPanel ? 8 : 0}
                >
                    <ObjectTree
                        database={database}
                        path={path}
                        databaseFullPath={databaseFullPath}
                    />
                    <div className={b('info')}>
                        {showInfoPanel ? (
                            <React.Fragment>
                                <div className={b('sticky-top')}>
                                    <div className={b('info-header')}>
                                        <div className={b('info-title')}>
                                            <div className={b('entity-type')}>
                                                {typeLabel ?? type?.replace('EPathType', '')}
                                            </div>
                                            <div className={b('path-name')}>{relativePath}</div>
                                        </div>
                                        <div className={b('info-controls')}>
                                            {renderCommonInfoControls()}
                                        </div>
                                    </div>
                                    <Flex
                                        className={b('schema-header')}
                                        justifyContent="space-between"
                                        alignItems="center"
                                    >
                                        <Text as="h3" variant="subheader-2">
                                            {i18n('title_schema')}
                                        </Text>
                                        <SchemaActions />
                                    </Flex>
                                </div>
                                <div className={b('overview-wrapper')}>
                                    <SchemaViewer
                                        type={type}
                                        path={path}
                                        database={database}
                                        databaseFullPath={databaseFullPath}
                                        visible={
                                            !isCollapsed && !commonInfoVisibilityState.collapsed
                                        }
                                    />
                                </div>
                            </React.Fragment>
                        ) : null}
                    </div>
                </SplitPane>
            </div>
            <Flex className={b('actions')} gap={0.5}>
                {!isCollapsed && <RefreshTreeButton />}
                <PaneVisibilityToggleButtons
                    collapseLabel={i18n('action_collapse-navigation-panel')}
                    expandLabel={i18n('action_expand-navigation-panel')}
                    onCollapse={onCollapseSummary}
                    onExpand={onExpandSummary}
                    isCollapsed={isCollapsed}
                    initialDirection="left"
                />
            </Flex>
        </div>
    );
}
