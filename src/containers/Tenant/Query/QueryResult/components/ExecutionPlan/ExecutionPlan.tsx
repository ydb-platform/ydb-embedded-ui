import React from 'react';

import {ArrowDownToLine, ArrowUpRightFromSquare} from '@gravity-ui/icons';
import {ActionTooltip, Alert, Button, Flex, Icon, Loader, useThemeValue} from '@gravity-ui/uikit';
import {skipToken} from '@reduxjs/toolkit/query';

import {useMultiTabQueryEditorEnabled} from '../../../../../../store/reducers/capabilities/hooks';
import {disableFullscreen} from '../../../../../../store/reducers/fullscreen';
import {planToSvgApi} from '../../../../../../store/reducers/planToSvg';
import type {QueryPlan, ScriptPlan} from '../../../../../../types/api/query';
import {cn} from '../../../../../../utils/cn';
import {downloadFile} from '../../../../../../utils/downloadFile';
import {prepareCommonErrorMessage} from '../../../../../../utils/errors';
import {useTypedDispatch, useTypedSelector} from '../../../../../../utils/hooks';
import i18n from '../../i18n';
import {StubMessage} from '../Stub/Stub';

import {getSvgPalette, themeSvg} from './svgTheme';
import {PLAN_ESCAPE, getSvgViewerDocument, prepareViewerSvg} from './svgViewer';

import './ExecutionPlan.scss';

const b = cn('ydb-execution-plan');

interface ExecutionPlanProps {
    database: string;
    plan?: QueryPlan | ScriptPlan;
}

export function ExecutionPlan({database, plan}: ExecutionPlanProps) {
    const theme = useThemeValue();
    const containerRef = React.useRef<HTMLDivElement>(null);
    const viewerRef = React.useRef<HTMLIFrameElement>(null);
    const tabHotkeysEnabled = useMultiTabQueryEditorEnabled();
    const isFullscreen = useTypedSelector((state) => state.fullscreen);
    const dispatch = useTypedDispatch();

    React.useEffect(() => {
        if (!isFullscreen) {
            return undefined;
        }
        const onMessage = (event: MessageEvent) => {
            const viewer = viewerRef.current;
            // Both frames have opaque origins. Only accept the focused viewer's SVG window.
            if (
                event.data === PLAN_ESCAPE &&
                event.origin === 'null' &&
                viewer &&
                document.activeElement === viewer &&
                event.source === viewer.contentWindow?.[0]
            ) {
                dispatch(disableFullscreen());
            }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [dispatch, isFullscreen]);

    const args = React.useMemo(() => (plan ? {database, plan} : skipToken), [database, plan]);
    const {
        currentData: svg,
        error,
        isFetching,
        refetch,
    } = planToSvgApi.usePlanToSvgQueryQuery(args);
    const [image, setImage] = React.useState<{
        source: typeof args;
        svg: string;
        theme: string;
        url?: string;
        viewerUrl?: string;
    }>();
    const [attempt, setAttempt] = React.useState(0);

    React.useEffect(() => {
        if (!svg || !containerRef.current) {
            return undefined;
        }
        const urls: string[] = [];
        const revokeUrls = () => urls.forEach((url) => URL.revokeObjectURL(url));
        try {
            const {svg: styledSvg, document: planDocument} = themeSvg(
                svg,
                getSvgPalette(containerRef.current),
            );
            const viewer = getSvgViewerDocument(
                prepareViewerSvg(planDocument, tabHotkeysEnabled),
                i18n('title_execution-plan'),
            );
            for (const blob of [
                new Blob([styledSvg], {type: 'image/svg+xml'}),
                new Blob([viewer], {type: 'text/html'}),
            ]) {
                urls.push(URL.createObjectURL(blob));
            }
            setImage({source: args, svg, theme, url: urls[0], viewerUrl: urls[1]});
            return revokeUrls;
        } catch {
            revokeUrls();
            setImage({source: args, svg, theme});
            return undefined;
        }
    }, [args, svg, theme, attempt, tabHotkeysEnabled]);

    const currentImage =
        image?.source === args && image.svg === svg && image.theme === theme ? image : undefined;
    const {url, viewerUrl} = currentImage ?? {};
    const renderContent = () => {
        if (!plan) {
            return <StubMessage message={i18n('context_execution-plan-unavailable')} />;
        }
        if (isFetching) {
            return (
                <Flex justifyContent="center" alignItems="center" className={b()}>
                    <Loader />
                </Flex>
            );
        }
        if (error || !svg || (currentImage && !viewerUrl)) {
            return (
                <Flex direction="column" gap={3} className={b('error')}>
                    <div role="alert">
                        <Alert
                            theme="danger"
                            message={
                                error
                                    ? prepareCommonErrorMessage(error)
                                    : i18n('alert_execution-plan-image')
                            }
                        />
                    </div>
                    <Button
                        onClick={() => {
                            setAttempt((value) => value + 1);
                            refetch();
                        }}
                    >
                        {i18n('action_retry')}
                    </Button>
                </Flex>
            );
        }
        return (
            <React.Fragment>
                <Flex gap={2} className={b('download')}>
                    <ActionTooltip title={i18n('action_open-svg')}>
                        <Button
                            view="raised"
                            href={viewerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            disabled={!viewerUrl}
                            aria-label={i18n('action_open-svg')}
                        >
                            <Icon data={ArrowUpRightFromSquare} size={16} />
                        </Button>
                    </ActionTooltip>
                    <ActionTooltip title={i18n('action_download-svg')}>
                        <Button
                            view="raised"
                            disabled={!url}
                            aria-label={i18n('action_download-svg')}
                            onClick={() => {
                                if (url) {
                                    downloadFile(url, 'query-plan.svg');
                                }
                            }}
                        >
                            <Icon data={ArrowDownToLine} size={16} />
                        </Button>
                    </ActionTooltip>
                </Flex>
                <div className={b('viewport')}>
                    {viewerUrl ? (
                        <iframe
                            ref={viewerRef}
                            className={b('viewer')}
                            src={viewerUrl}
                            sandbox="allow-scripts"
                            title={i18n('title_execution-plan')}
                        />
                    ) : (
                        <Loader />
                    )}
                </div>
            </React.Fragment>
        );
    };
    return (
        <div className={b()} ref={containerRef}>
            {renderContent()}
        </div>
    );
}
