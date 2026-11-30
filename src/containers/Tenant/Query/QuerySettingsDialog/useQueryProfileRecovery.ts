import React from 'react';

import type {SettingsObject} from '../../../../store/reducers/settings/types';

type ReadProfile = () => Promise<SettingsObject>;

export function useQueryProfileRecovery(open: boolean, readBeforeWrite?: ReadProfile) {
    // A late success doesn't change the values used to initialize the open draft.
    const [readAtOpen] = React.useState(() => readBeforeWrite);
    const recover = readAtOpen ?? readBeforeWrite;
    const pending = React.useRef<Promise<SettingsObject> | null>(null);
    const [status, setStatus] = React.useState<'idle' | 'reading' | 'error'>('idle');

    React.useLayoutEffect(() => {
        if (!open) {
            setStatus('idle');
        }
        return () => {
            pending.current = null;
        };
    }, [open]);

    const read = async () => {
        if (!recover || pending.current) {
            return undefined;
        }
        const request = recover();
        pending.current = request;
        setStatus('reading');
        const profile = await request.catch(() => undefined);
        if (pending.current !== request) {
            return undefined;
        }
        pending.current = null;
        setStatus(profile ? 'idle' : 'error');
        return profile;
    };

    return {read: recover ? read : undefined, status};
}
