import type {TPathID} from './shared';

export interface TCdcStreamDescription {
    Name?: string;
    Mode?: ECdcStreamMode;
    Format?: ECdcStreamFormat;
    PathId?: TPathID;
    State?: ECdcStreamState;
    /** uint64 */
    SchemaVersion?: string;
    /** Valid only in the ECdcStreamStateScan state */
    ScanProgress?: TCdcStreamScanProgress;
}

export interface TCdcStreamScanProgress {
    /** uint32 */
    ShardsTotal?: number;
    /** uint32 */
    ShardsCompleted?: number;
}

enum ECdcStreamMode {
    ECdcStreamModeInvalid = 'ECdcStreamModeInvalid',
    ECdcStreamModeKeysOnly = 'ECdcStreamModeKeysOnly',
    ECdcStreamModeUpdate = 'ECdcStreamModeUpdate',
    ECdcStreamModeNewImage = 'ECdcStreamModeNewImage',
    ECdcStreamModeOldImage = 'ECdcStreamModeOldImage',
    ECdcStreamModeNewAndOldImages = 'ECdcStreamModeNewAndOldImages',
}

enum ECdcStreamFormat {
    ECdcStreamFormatInvalid = 'ECdcStreamFormatInvalid',
    ECdcStreamFormatProto = 'ECdcStreamFormatProto',
    ECdcStreamFormatJson = 'ECdcStreamFormatJson',
}

export enum ECdcStreamState {
    ECdcStreamStateInvalid = 'ECdcStreamStateInvalid',
    ECdcStreamStateReady = 'ECdcStreamStateReady',
    ECdcStreamStateDisabled = 'ECdcStreamStateDisabled',
    ECdcStreamStateScan = 'ECdcStreamStateScan',
}
