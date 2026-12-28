import {mergeRsbuildConfig} from '@rsbuild/core';

import base from '../../rsbuild.config';

export default mergeRsbuildConfig(base, {
    // Parallel first visits can race an on-demand rebuild of Monaco's CSS.
    dev: {lazyCompilation: false},
    source: {entry: {index: './tests/controlPlane/entry.tsx'}},
    html: {template: './tests/controlPlane/index.html'},
});
