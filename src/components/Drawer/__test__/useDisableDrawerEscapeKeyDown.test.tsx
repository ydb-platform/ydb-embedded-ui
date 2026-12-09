import React from 'react';

import {ThemeProvider} from '@gravity-ui/uikit';
import {createRoot} from 'react-dom/client';
import type {Root} from 'react-dom/client';

import {DrawerWrapper, useDisableDrawerEscapeKeyDown} from '../Drawer';
import {DrawerContextProvider} from '../DrawerContext';

jest.mock('../../../utils/hooks/useSetting', () => {
    const saveWidth = jest.fn();
    return {useSetting: () => [undefined, saveWidth]};
});

Object.defineProperties(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: {configurable: true, value: true},
    ResizeObserver: {
        configurable: true,
        value: class {
            observe = jest.fn();
            disconnect = jest.fn();
        },
    },
});

function EscapeLock({disabled}: {disabled: boolean}) {
    useDisableDrawerEscapeKeyDown(disabled);
    return null;
}

describe('useDisableDrawerEscapeKeyDown', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        // jsdom does not measure the drawer host.
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        React.act(() => root.unmount());
        container.remove();
        jest.restoreAllMocks();
    });

    it.each(['drawer', 'document'])(
        'blocks Escape from the %s until the last lock is released',
        async (eventTarget) => {
            const onClose = jest.fn();
            const renderDrawer = (firstLockActive: boolean, secondLockMounted: boolean) =>
                React.act(async () => {
                    root.render(
                        <ThemeProvider theme="light">
                            <DrawerContextProvider>
                                <DrawerWrapper
                                    isDrawerVisible
                                    onCloseDrawer={onClose}
                                    renderDrawerContent={() => (
                                        <React.Fragment>
                                            <EscapeLock disabled={firstLockActive} />
                                            {secondLockMounted && <EscapeLock disabled />}
                                        </React.Fragment>
                                    )}
                                >
                                    {null}
                                </DrawerWrapper>
                            </DrawerContextProvider>
                        </ThemeProvider>,
                    );
                });

            await renderDrawer(true, true);
            const drawer = container.querySelector('[role="dialog"]');
            if (!drawer) {
                throw new Error('Drawer did not mount');
            }

            const target = eventTarget === 'drawer' ? drawer : document;
            const pressEscape = () =>
                React.act(async () => {
                    target.dispatchEvent(
                        new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}),
                    );
                });

            await pressEscape();
            expect(onClose).not.toHaveBeenCalled();

            await renderDrawer(false, true);
            await pressEscape();
            expect(onClose).not.toHaveBeenCalled();

            await renderDrawer(false, false);
            await pressEscape();
            expect(onClose).toHaveBeenCalledTimes(1);
        },
    );
});
