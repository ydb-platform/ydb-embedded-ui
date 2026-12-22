import React from 'react';

import {Button, Icon} from '@gravity-ui/uikit';

import {disableFullscreen} from '../../store/reducers/fullscreen';
import {cn} from '../../utils/cn';
import {useTypedDispatch, useTypedSelector} from '../../utils/hooks';
import {useResizeObserverTrigger} from '../../utils/hooks/useResizeObserverTrigger';
import {Portal} from '../Portal/Portal';

import {useFullscreenContext} from './FullscreenContext';

import disableFullscreenIcon from '../../assets/icons/disableFullscreen.svg';

import './Fullscreen.scss';

const b = cn('ydb-fullscreen');

interface FullscreenProps {
    children: React.ReactNode;
    className?: string;
    rightInset?: number;
    keepInPlace?: boolean;
}

export function Fullscreen({
    children,
    className,
    rightInset = 0,
    keepInPlace = false,
}: FullscreenProps) {
    const inPlace = keepInPlace && typeof CSS !== 'undefined' && CSS.supports('selector(:has(*))');
    const isFullscreen = useTypedSelector((state) => state.fullscreen);
    const dispatch = useTypedDispatch();
    const fullscreenRootRef = useFullscreenContext();
    const normalizedRightInset = Number.isFinite(rightInset) ? Math.max(0, rightInset) : 0;
    const fullscreenStyle = React.useMemo<React.CSSProperties | undefined>(() => {
        return isFullscreen && normalizedRightInset > 0 ? {right: normalizedRightInset} : undefined;
    }, [isFullscreen, normalizedRightInset]);
    const closeButtonStyle = React.useMemo<React.CSSProperties | undefined>(() => {
        return isFullscreen && normalizedRightInset > 0
            ? {right: 20 + normalizedRightInset}
            : undefined;
    }, [isFullscreen, normalizedRightInset]);

    const onDisableFullScreen = React.useCallback(() => {
        dispatch(disableFullscreen());
    }, [dispatch]);

    React.useEffect(() => {
        const escFunction = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onDisableFullScreen();
            }
        };

        document.addEventListener('keydown', escFunction, false);
        return () => {
            document.removeEventListener('keydown', escFunction, false);
        };
    }, [onDisableFullScreen]);

    const [container, setContainer] = React.useState<HTMLDivElement | null>(null);
    React.useEffect(() => {
        const div = document.createElement('div');
        fullscreenRootRef.current?.appendChild(div);
        div.style.display = 'contents';
        setContainer(div);
        return () => {
            setContainer(null);
            div.remove();
        };
    }, [fullscreenRootRef]);

    const ref = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        const parent = isFullscreen && !inPlace ? fullscreenRootRef.current : ref.current;
        if (container && parent && container.parentNode !== parent) {
            parent.appendChild(container);
        }
    }, [container, fullscreenRootRef, isFullscreen, inPlace]);

    const panelRef = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        const panel = panelRef.current;
        if (!isFullscreen || !inPlace || !panel) {
            return undefined;
        }
        const parent = fullscreenRootRef.current?.offsetParent;
        if (!parent) {
            return undefined;
        }
        // Keep the iframe mounted and match the portal bounds without covering app overlays.
        const updateBounds = () => {
            const {top, left, width, height} = parent.getBoundingClientRect();
            panel.style.inset = `${top}px auto auto ${left}px`;
            panel.style.width = `${width - normalizedRightInset}px`;
            panel.style.height = `${height}px`;
        };
        updateBounds();
        const observer = new ResizeObserver(updateBounds);
        observer.observe(parent);
        window.addEventListener('scroll', updateBounds, true);
        return () => {
            observer.disconnect();
            window.removeEventListener('scroll', updateBounds, true);
            panel.style.inset = '';
            panel.style.width = '';
            panel.style.height = '';
        };
    }, [container, fullscreenRootRef, isFullscreen, inPlace, normalizedRightInset]);

    // Trigger resize event when fullscreen state changes to force virtualization recalculation
    useResizeObserverTrigger([isFullscreen]);

    if (!container) {
        return null;
    }

    return (
        <div ref={ref} style={{display: 'contents'}}>
            <Portal container={container}>
                <div
                    ref={panelRef}
                    className={b(
                        {fullscreen: isFullscreen, fixed: isFullscreen && inPlace},
                        className,
                    )}
                    style={fullscreenStyle}
                >
                    <Button
                        onClick={onDisableFullScreen}
                        view="raised"
                        className={b('close-button')}
                        style={closeButtonStyle}
                    >
                        <Icon data={disableFullscreenIcon} />
                    </Button>
                    <div className={b('content')}>{children}</div>
                </div>
            </Portal>
        </div>
    );
}
