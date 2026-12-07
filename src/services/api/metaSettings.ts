import {isPlainObject} from 'lodash';

import type {
    GetSettingResponse,
    GetSettingsParams,
    GetSingleSettingParams,
    SetSettingResponse,
    SetSingleSettingParams,
    SettingValue,
} from '../../types/api/settings';
import {uiFactory} from '../../uiFactory/uiFactory';
import {serializeUserSettingBody} from '../../utils/userSettingBody';

import {BaseMetaAPI} from './baseMeta';

interface PendingRequest {
    resolve: (value: SettingValue | undefined) => void;
    reject: (error: unknown) => void;
}

function joinBaseUrlAndPath(baseUrl: string, path: string) {
    const normalizedBaseUrl = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${normalizedBaseUrl}${normalizedPath}`;
}

export class MetaSettingsAPI extends BaseMetaAPI {
    private batchTimeout: NodeJS.Timeout | undefined = undefined;
    private requestQueue: Map<string, PendingRequest[]> | undefined = undefined;

    getPath(path: string, clusterName?: string) {
        const settingsUserId = uiFactory.settingsBackend?.getUserId?.();
        const metaSettingsBaseUrl = uiFactory.settingsBackend?.getEndpoint?.();
        if (metaSettingsBaseUrl && settingsUserId) {
            return joinBaseUrlAndPath(metaSettingsBaseUrl, path);
        }

        return super.getPath(path, clusterName);
    }

    getSingleSetting({
        name,
        preventBatching,
    }: GetSingleSettingParams & {preventBatching?: boolean}) {
        if (preventBatching) {
            return this.get<SettingValue | undefined>(this.getPath('/meta/user_settings'), {name});
        }

        return new Promise<SettingValue | undefined>((resolve, reject) => {
            if (!this.requestQueue) {
                this.initBatch();
            }

            if (!this.requestQueue?.has(name)) {
                this.requestQueue?.set(name, []);
            }

            this.requestQueue?.get(name)?.push({
                resolve,
                reject,
            });
        });
    }

    setSingleSetting(params: SetSingleSettingParams) {
        return this.post<SetSettingResponse>(
            this.getPath('/meta/user_settings'),
            serializeUserSettingBody(params.value),
            {name: params.name},
            {headers: {'Content-Type': 'application/json'}},
        );
    }
    async getSettings(params: GetSettingsParams) {
        const response = await this.post<GetSettingResponse>(
            this.getPath('/meta/get_user_settings'),
            params,
            {},
        );
        if (!isPlainObject(response)) {
            throw new Error('Invalid settings response');
        }
        return response;
    }

    private initBatch() {
        this.requestQueue = new Map();
        this.batchTimeout = setTimeout(() => {
            this.flushBatch();
        }, 100);
    }

    private flushBatch() {
        if (!this.requestQueue || !this.requestQueue.size) {
            return;
        }

        const batch = this.requestQueue;
        clearTimeout(this.batchTimeout);
        this.requestQueue = undefined;
        this.batchTimeout = undefined;

        const settingNames = Array.from(batch.keys());

        this.getSettings({name: settingNames})
            .then((response) => {
                batch.forEach((pendingRequests, name) => {
                    pendingRequests.forEach((request) => request.resolve(response[name]));
                });
            })
            .catch((error) => {
                batch.forEach((pendingRequests) => {
                    pendingRequests.forEach((request) => {
                        request.reject(error);
                    });
                });
            });
    }
}
