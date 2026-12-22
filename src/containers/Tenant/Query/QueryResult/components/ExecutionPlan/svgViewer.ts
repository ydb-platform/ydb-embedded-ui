import {isMacOS} from '../../../../../../utils/platform';

export const PLAN_ESCAPE = 'ydb:execution-plan:escape';

// Keep UI-specific handlers out of the downloaded plan and inactive in a standalone tab.
export function prepareViewerSvg(plan: Document, tabHotkeysEnabled: boolean) {
    const script = plan.createElementNS('http://www.w3.org/2000/svg', 'script');
    script.setAttribute('id', 'ydb-plan-viewer-controls');
    script.textContent = `
        if (window.parent !== window.parent.parent) {
            window.addEventListener('keydown', (event) => {
                if (!event.isTrusted) return;
                if (event.key === 'Escape') {
                    window.parent.parent.postMessage('${PLAN_ESCAPE}', ${JSON.stringify(window.location.origin)});
                    return;
                }

                // Give the host the next key of a tab shortcut without forwarding keystrokes.
                if (
                    ${tabHotkeysEnabled} &&
                    event.${isMacOS() ? 'metaKey' : 'ctrlKey'} &&
                    (event.altKey || event.shiftKey) &&
                    ['Meta', 'Control', 'Alt', 'Shift'].includes(event.key) &&
                    window.getSelection()?.isCollapsed
                ) {
                    window.parent.parent.focus();
                }
            });

            // Resize and scroll can arrive in either order. Keep the requested offset
            // when a larger viewport clamps it, unless the user moves that axis.
            let width = window.innerWidth, height = window.innerHeight;
            let targetX = window.scrollX, targetY = window.scrollY;
            let visibleX = targetX, visibleY = targetY;
            function syncScroll() {
                if (window.innerWidth <= width && window.scrollX !== visibleX) {
                    targetX = window.scrollX;
                }
                if (window.innerHeight <= height && window.scrollY !== visibleY) {
                    targetY = window.scrollY;
                }
                const restoreX = window.innerWidth < width && targetX > window.scrollX;
                const restoreY = window.innerHeight < height && targetY > window.scrollY;
                if (restoreX || restoreY) {
                    window.scrollTo(restoreX ? targetX : window.scrollX, restoreY ? targetY : window.scrollY);
                }
                width = window.innerWidth;
                height = window.innerHeight;
                visibleX = window.scrollX;
                visibleY = window.scrollY;
            }
            window.addEventListener('scroll', syncScroll);
            window.addEventListener('resize', syncScroll);
        }
    `;
    plan.documentElement.append(script);
    return new XMLSerializer().serializeToString(plan);
}

export function getSvgViewerDocument(svg: string, title: string): string {
    const viewer = document.implementation.createHTMLDocument(title);
    const policy = viewer.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    // Data documents inherit this policy; scripts can operate the plan, but cannot use the network.
    policy.content =
        "default-src 'none'; frame-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
    viewer.head.prepend(policy);
    viewer.body.style.margin = '0';
    const frame = viewer.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = title;
    frame.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    frame.style.cssText = 'display: block; width: 100vw; height: 100vh; border: 0;';
    viewer.body.append(frame);
    return `<!doctype html>${viewer.documentElement.outerHTML}`;
}
