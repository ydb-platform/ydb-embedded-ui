export const PLAN_ESCAPE = 'ydb:execution-plan:escape';

// Keep UI-specific handlers out of the downloaded plan and inactive in a standalone tab.
export function prepareViewerSvg(plan: Document) {
    const script = plan.createElementNS('http://www.w3.org/2000/svg', 'script');
    script.setAttribute('id', 'ydb-plan-viewer-controls');
    script.textContent = `
        if (window.parent !== window.parent.parent) {
            window.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && event.isTrusted) {
                    window.parent.parent.postMessage('${PLAN_ESCAPE}', ${JSON.stringify(window.location.origin)});
                }
            });

            // When the whole plan fits, the browser clamps the scroll offset to zero.
            let x = 0, y = 0;
            let viewportWidth = window.innerWidth, viewportHeight = window.innerHeight;
            window.addEventListener('scroll', () => {
                const {width, height} = document.documentElement.getBoundingClientRect();
                if (width > window.innerWidth) x = window.scrollX;
                if (height > window.innerHeight) y = window.scrollY;
            });
            window.addEventListener('resize', () => {
                const {width, height} = document.documentElement.getBoundingClientRect();
                const restoreX = width <= viewportWidth && width > window.innerWidth;
                const restoreY = height <= viewportHeight && height > window.innerHeight;
                viewportWidth = window.innerWidth;
                viewportHeight = window.innerHeight;
                if (restoreX || restoreY) {
                    window.scrollTo(restoreX ? x : window.scrollX, restoreY ? y : window.scrollY);
                }
            });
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
