const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const paletteTokens = {
    '--stage-main': '--g-color-base-generic',
    '--stage-clone': '--g-color-base-generic-accent',
    '--stage-text': '--g-color-text-primary',
    '--stage-texthl': '--g-color-text-danger',
    '--stage-grid': '--g-color-line-generic',
    '--column-header': '--g-color-base-generic-hover',
    '--conn-fill': '--g-color-base-generic-accent',
    '--conn-line': '--g-color-line-generic-accent',
    '--conn-text': '--g-color-text-complementary',
    '--text-summary': '--g-color-text-primary',
} as const;

type Palette = Partial<Record<keyof typeof paletteTokens, string>> & {
    background?: string;
    selection?: string;
    selectionLine?: string;
};

export function getSvgPalette(container: Element): Palette {
    const styles = getComputedStyle(container);
    return {
        ...Object.fromEntries(
            Object.entries(paletteTokens).map(([name, token]) => [
                name,
                styles.getPropertyValue(token).trim(),
            ]),
        ),
        background: styles.getPropertyValue('--g-color-base-background').trim(),
        selection: styles.getPropertyValue('--g-color-base-selection').trim(),
        selectionLine: styles.getPropertyValue('--g-color-line-brand').trim(),
    };
}

export function themeSvg(svg: string, palette: Palette) {
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = document.documentElement;
    if (
        document.getElementsByTagName('parsererror').length ||
        root.localName !== 'svg' ||
        root.namespaceURI !== SVG_NAMESPACE
    ) {
        throw new Error('Invalid execution plan SVG');
    }
    const declarations = Object.keys(paletteTokens).flatMap((name) => {
        const value = palette[name as keyof Palette];
        return value && new RegExp(`var\\(\\s*${name}\\s*[,)]`).test(svg)
            ? [`${name}: ${value};`]
            : [];
    });
    const rules: string[] = [];
    if (declarations.length) {
        if (palette.background) {
            declarations.push(`background-color: ${palette.background};`);
        }
        rules.push(`:root {${declarations.join('')}}`);
    }

    // plan2svg hardcodes selection colors on both groups and individual shapes.
    if (svg.includes('.selected')) {
        const selected = 'svg:root :is(.selected, g.selected *)';
        if (palette.selection) {
            rules.push(
                `${selected}:is(rect.stage, rect.clone, rect.background, circle.stage, polygon.conn, path.conn) {fill: ${palette.selection};}`,
            );
        }
        if (palette.selectionLine) {
            rules.push(
                `${selected}:is(path.conn, path.blocks) {stroke: ${palette.selectionLine};}`,
            );
        }
    }
    if (!rules.length) {
        return {document, svg};
    }
    const style = document.createElementNS(SVG_NAMESPACE, 'style');
    style.setAttribute('id', 'ydb-query-plan-palette');
    style.textContent = rules.join('\n');
    root.insertBefore(style, root.firstChild);
    return {document, svg: new XMLSerializer().serializeToString(document)};
}
