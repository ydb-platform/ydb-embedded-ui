import React from 'react';

import {
    Alert,
    Button,
    Dialog,
    Disclosure,
    HelpMark,
    SegmentedRadioGroup,
    Switch,
    TextArea,
    TextInput,
} from '@gravity-ui/uikit';
import {zodResolver} from '@hookform/resolvers/zod';
import {flushSync} from 'react-dom';
import type {FieldErrors} from 'react-hook-form';
import {Controller, useForm} from 'react-hook-form';
import type {z} from 'zod';

import {
    useSnapshotReadWriteAvailable,
    useTracingLevelOptionAvailable,
} from '../../../../store/reducers/capabilities/hooks';
import {
    selectQueryAction,
    setQueryAction,
} from '../../../../store/reducers/queryActions/queryActions';
import type {QueryMode, QuerySettings} from '../../../../types/store/query';
import {cn} from '../../../../utils/cn';
import {BRAND_BUTTON_CLASS} from '../../../../utils/constants';
import {formatNumber} from '../../../../utils/dataFormatters/dataFormatters';
import {
    useQuerySettings,
    useQueryStreamingSetting,
    useResourcePools,
    useTypedDispatch,
    useTypedSelector,
} from '../../../../utils/hooks';
import {
    DEFAULT_QUERY_SETTINGS,
    RESOURCE_POOL_NO_OVERRIDE_VALUE,
    TRACING_LEVELS,
    TRANSACTION_MODES,
    TRANSACTION_MODES_TITLES,
    getEffectiveQueryTimeout,
    getEffectiveTransactionMode,
    isStreamingSupportedForMode,
    querySettingsRestoreSchema,
    querySettingsValidationSchema,
} from '../../../../utils/query';
import {reachMetricaGoal} from '../../../../utils/yaMetrica';
import {useCurrentSchema} from '../../TenantContext';

import {QuerySettingsSelect} from './QuerySettingsSelect';
import {QuerySettingsTimeout} from './QuerySettingsTimeout';
import {QUERY_SETTINGS_FIELD_SETTINGS} from './constants';
import {getQuerySettingsChanges} from './getQuerySettingsChanges';
import {getQuerySettingsMetricaParams} from './getQuerySettingsMetricaParams';
import i18n from './i18n';
import {useQueryProfileRecovery} from './useQueryProfileRecovery';

import './QuerySettingsDialog.scss';

const b = cn('ydb-query-settings-dialog');

function focusRecoveryError(element: HTMLDivElement | null) {
    element?.focus();
}

export function QuerySettingsDialog() {
    const dispatch = useTypedDispatch();
    const queryAction = useTypedSelector(selectQueryAction);
    const settings = useQuerySettings();
    const open = queryAction === 'settings';
    const onClose = React.useCallback(() => dispatch(setQueryAction('idle')), [dispatch]);

    return (
        <Dialog
            open={open}
            size="s"
            contentOverflow="auto"
            onClose={onClose}
            className={b()}
            modalClassName={b('modal')}
            aria-label={i18n('action.settings')}
        >
            <Dialog.Header className={b('header')} caption={i18n('action.settings')} />
            <QuerySettingsForm open={open} settings={settings} onClose={onClose} />
        </Dialog>
    );
}

interface QuerySettingsFormProps {
    open: boolean;
    settings: ReturnType<typeof useQuerySettings>;
    onClose: () => void;
}

type QuerySettingsFormInput = z.input<typeof querySettingsValidationSchema>;

const advancedFields = [
    'queryMode',
    'tracingLevel',
    'outputChunkMaxSize',
    'pragmas',
    'timeout',
] as const;

function SettingRow({
    name,
    labelFor = name,
    help,
    children,
}: {
    name: keyof QuerySettings;
    labelFor?: string;
    help?: string;
    children: React.ReactNode;
}) {
    const title = QUERY_SETTINGS_FIELD_SETTINGS[name].title;
    return (
        <div className={b('dialog-row')}>
            <div className={b('field-title')}>
                <label htmlFor={labelFor}>{title}</label>
                {help && (
                    <HelpMark
                        aria-label={i18n('context_field-help', {field: title})}
                        popoverProps={{placement: ['top', 'bottom'], className: b('help-popup')}}
                    >
                        {help}
                    </HelpMark>
                )}
            </div>
            <div className={b('control-wrapper', {[name]: true})}>{children}</div>
        </div>
    );
}

function SettingsFields({disabled, children}: React.PropsWithChildren<{disabled: boolean}>) {
    return (
        <fieldset className={b('fields')} disabled={disabled}>
            <Dialog.Body className={b('dialog-body')}>{children}</Dialog.Body>
        </fieldset>
    );
}

function QuerySettingsForm({open, settings: querySettings, onClose}: QuerySettingsFormProps) {
    const [initialValues, updateSettings, recoverProfile] = querySettings;
    const [baselineSettings, setBaselineSettings] = React.useState(initialValues);
    const recovery = useQueryProfileRecovery(open, recoverProfile);
    const timeoutResetByMode = React.useRef(false);
    const [advancedExpanded, setAdvancedExpanded] = React.useState(false);
    const {
        control,
        handleSubmit,
        setValue,
        watch,
        formState: {errors},
    } = useForm<QuerySettingsFormInput, unknown, QuerySettings>({
        defaultValues: baselineSettings,
        resolver: zodResolver(querySettingsValidationSchema),
    });
    const enableTracingLevel = useTracingLevelOptionAvailable();
    const enableSnapshotReadWrite = useSnapshotReadWriteAvailable();
    const [isQueryStreamingEnabled] = useQueryStreamingSetting();
    const {database} = useCurrentSchema();
    const resourcePool = watch('resourcePool');
    const {
        resourcePools,
        normalizedResourcePool,
        isLoading: isResourcePoolsLoading,
    } = useResourcePools(database, resourcePool);
    const resourcePoolOptions = React.useMemo(
        () => [
            {
                value: RESOURCE_POOL_NO_OVERRIDE_VALUE,
                content: i18n('form.resource-pool.no-override'),
            },
            ...resourcePools.map((name) => ({value: name, content: name})),
        ],
        [resourcePools],
    );

    const timeout = watch('timeout');
    const queryMode = watch('queryMode');
    const statisticsMode = watch('statisticsMode');

    React.useEffect(() => {
        if (isResourcePoolsLoading || !resourcePool || resourcePool === normalizedResourcePool) {
            return;
        }
        setValue('resourcePool', normalizedResourcePool);
        // A pool selected automatically is the starting point for tracking user edits.
        setBaselineSettings((settings) => ({...settings, resourcePool: normalizedResourcePool}));
    }, [isResourcePoolsLoading, resourcePool, normalizedResourcePool, setValue]);

    const transactionModeOptions = React.useMemo(
        () =>
            QUERY_SETTINGS_FIELD_SETTINGS.transactionMode.options.filter((option) => {
                // Keep a previously saved mode available for this draft, including undoing an unsaved change.
                return (
                    option.value !== TRANSACTION_MODES.snapshotrw ||
                    (enableSnapshotReadWrite &&
                        baselineSettings.transactionMode === TRANSACTION_MODES.snapshotrw)
                );
            }),
        [enableSnapshotReadWrite, baselineSettings.transactionMode],
    );

    const updateTimeoutForQueryMode = (mode: QueryMode) => {
        if (mode === 'query') {
            timeoutResetByMode.current = true;
            setValue('timeout', null);
        } else if (timeout === null) {
            setValue('timeout', '');
        }
    };

    const automaticTimeoutFor = (initial: QuerySettings, mode: QueryMode) =>
        getEffectiveQueryTimeout(
            {
                ...initial,
                queryMode: mode,
                timeout: timeoutResetByMode.current ? null : initial.timeout,
            },
            isQueryStreamingEnabled,
        );

    const submit = async (data: QuerySettings) => {
        let initial = baselineSettings;
        let applied = data;
        if (recovery.read) {
            const initialTimeoutInDraftMode = getEffectiveQueryTimeout(
                {...initial, queryMode: data.queryMode},
                isQueryStreamingEnabled,
            );
            const {changed} = getQuerySettingsChanges(
                initial,
                data,
                isQueryStreamingEnabled,
                initialTimeoutInDraftMode,
            );
            if (!changed.length) {
                onClose();
                return;
            }
            const profile = await recovery.read();
            if (!profile) {
                return;
            }
            initial = querySettingsRestoreSchema.parse(profile);
            const edits: Partial<QuerySettings> = Object.fromEntries(
                changed.map((key) => [key, data[key]]),
            );
            if (edits.queryMode && timeoutResetByMode.current) {
                edits.timeout = data.timeout;
            }
            applied = {...initial, ...edits};
            updateSettings(edits, profile);
        } else {
            updateSettings(data);
        }
        onClose();

        const params = getQuerySettingsMetricaParams(
            initial,
            applied,
            isQueryStreamingEnabled,
            automaticTimeoutFor(initial, applied.queryMode),
        );
        if (params) {
            try {
                reachMetricaGoal('applyQuerySettings', params);
            } catch {
                // The host's optional analytics counter can throw synchronously.
            }
        }
    };
    const revealInvalidField = () => {
        if (!advancedExpanded) {
            // The field must be visible before native validation or react-hook-form focuses it.
            flushSync(() => setAdvancedExpanded(true));
        }
    };
    const showErrors = (formErrors: FieldErrors<QuerySettingsFormInput>) => {
        if (advancedFields.some((field) => formErrors[field])) {
            revealInvalidField();
        }
    };

    return (
        <form onSubmit={handleSubmit(submit, showErrors)}>
            <SettingsFields disabled={recovery.status === 'reading'}>
                {recovery.status === 'error' && (
                    <div ref={focusRecoveryError} role="alert" tabIndex={-1}>
                        <Alert theme="danger" message={i18n('error_read-settings')} />
                    </div>
                )}
                <SettingRow name="statisticsMode">
                    <Controller
                        name="statisticsMode"
                        control={control}
                        render={({field}) => (
                            <SegmentedRadioGroup
                                {...field}
                                aria-label={QUERY_SETTINGS_FIELD_SETTINGS.statisticsMode.title}
                                onUpdate={field.onChange}
                            >
                                {QUERY_SETTINGS_FIELD_SETTINGS.statisticsMode.options.map(
                                    (option) => (
                                        <SegmentedRadioGroup.Option
                                            key={option.value}
                                            value={option.value}
                                        >
                                            {option.content}
                                        </SegmentedRadioGroup.Option>
                                    ),
                                )}
                            </SegmentedRadioGroup>
                        )}
                    />
                    <div className={b('description')}>
                        {
                            QUERY_SETTINGS_FIELD_SETTINGS.statisticsMode.options.find(
                                (option) => option.value === statisticsMode,
                            )?.text
                        }
                    </div>
                </SettingRow>
                <SettingRow name="limitRows" help={i18n('context_limit-rows')}>
                    <Controller
                        name="limitRows"
                        control={control}
                        render={({field: {ref, ...field}}) => {
                            const rows = Number(field.value);
                            const grouped = Number.isSafeInteger(rows) && rows >= 1000;
                            return (
                                <TextInput
                                    id="limitRows"
                                    type="number"
                                    {...field}
                                    controlRef={ref}
                                    value={field.value?.toString() ?? ''}
                                    className={b('limit-rows', {grouped})}
                                    placeholder={formatNumber(DEFAULT_QUERY_SETTINGS.limitRows)}
                                    validationState={errors.limitRows ? 'invalid' : undefined}
                                    errorMessage={errors.limitRows?.message}
                                    endContent={
                                        <span className={b('postfix')}>
                                            {grouped && (
                                                <span className={b('grouped-rows')} aria-hidden>
                                                    {formatNumber(rows)}
                                                </span>
                                            )}
                                            {i18n('form.limit.rows')}
                                        </span>
                                    }
                                />
                            );
                        }}
                    />
                </SettingRow>
                <SettingRow name="transactionMode" help={i18n('context_transaction-mode')}>
                    <Controller
                        name="transactionMode"
                        control={control}
                        render={({field}) => {
                            const effectiveMode = getEffectiveTransactionMode(
                                field.value,
                                enableSnapshotReadWrite,
                            );
                            // A fallback is a placeholder so explicitly picking it updates the draft.
                            return (
                                <QuerySettingsSelect
                                    id="transactionMode"
                                    ariaLabel={QUERY_SETTINGS_FIELD_SETTINGS.transactionMode.title}
                                    setting={
                                        field.value === effectiveMode ? field.value : undefined
                                    }
                                    placeholder={TRANSACTION_MODES_TITLES[effectiveMode]}
                                    onUpdateSetting={field.onChange}
                                    settingOptions={transactionModeOptions}
                                />
                            );
                        }}
                    />
                </SettingRow>
                <SettingRow name="resourcePool" help={i18n('context_resource-pool')}>
                    <Controller
                        name="resourcePool"
                        control={control}
                        render={({field}) => (
                            <QuerySettingsSelect
                                id="resourcePool"
                                ariaLabel={QUERY_SETTINGS_FIELD_SETTINGS.resourcePool.title}
                                setting={field.value ?? RESOURCE_POOL_NO_OVERRIDE_VALUE}
                                disabled={isResourcePoolsLoading || !resourcePools.length}
                                onUpdateSetting={field.onChange}
                                settingOptions={resourcePoolOptions}
                            />
                        )}
                    />
                </SettingRow>
                <Disclosure
                    className={b('advanced')}
                    summary={i18n('action_advanced-settings')}
                    expanded={advancedExpanded}
                    onUpdate={setAdvancedExpanded}
                    arrowPosition="end"
                    keepMounted
                >
                    <Disclosure.Summary>
                        {(_props, summary) =>
                            React.cloneElement(summary, {className: b('advanced-toggle')})
                        }
                    </Disclosure.Summary>
                    <div
                        className={b('advanced-fields')}
                        hidden={!advancedExpanded}
                        onInvalid={revealInvalidField}
                    >
                        <SettingRow name="queryMode" help={i18n('context_query-type')}>
                            <Controller
                                name="queryMode"
                                control={control}
                                render={({field}) => (
                                    <QuerySettingsSelect
                                        id="queryMode"
                                        ariaLabel={QUERY_SETTINGS_FIELD_SETTINGS.queryMode.title}
                                        setting={field.value}
                                        onUpdateSetting={(mode) => {
                                            field.onChange(mode);
                                            updateTimeoutForQueryMode(mode);
                                        }}
                                        settingOptions={
                                            QUERY_SETTINGS_FIELD_SETTINGS.queryMode.options
                                        }
                                    />
                                )}
                            />
                        </SettingRow>
                        {enableTracingLevel && (
                            <SettingRow
                                name="tracingLevel"
                                labelFor="tracing-switch"
                                help={i18n('context_tracing')}
                            >
                                <Controller
                                    name="tracingLevel"
                                    control={control}
                                    render={({field}) => (
                                        <div className={b('tracing')}>
                                            <Switch
                                                id="tracing-switch"
                                                checked={field.value !== TRACING_LEVELS.off}
                                                onUpdate={(enabled) =>
                                                    field.onChange(
                                                        enabled
                                                            ? TRACING_LEVELS.toplevel
                                                            : TRACING_LEVELS.off,
                                                    )
                                                }
                                            />
                                            <QuerySettingsSelect
                                                id="tracingLevel"
                                                ariaLabel={i18n('form.tracing-level')}
                                                disabled={field.value === TRACING_LEVELS.off}
                                                setting={
                                                    field.value === TRACING_LEVELS.off
                                                        ? TRACING_LEVELS.toplevel
                                                        : field.value
                                                }
                                                onUpdateSetting={field.onChange}
                                                settingOptions={QUERY_SETTINGS_FIELD_SETTINGS.tracingLevel.options.filter(
                                                    (option) => option.value !== TRACING_LEVELS.off,
                                                )}
                                            />
                                        </div>
                                    )}
                                />
                            </SettingRow>
                        )}
                        {isQueryStreamingEnabled && (
                            <SettingRow
                                name="outputChunkMaxSize"
                                help={i18n('context_output-chunk-max-size')}
                            >
                                <Controller
                                    name="outputChunkMaxSize"
                                    control={control}
                                    render={({field: {ref, ...field}}) => (
                                        <TextInput
                                            id="outputChunkMaxSize"
                                            type="number"
                                            {...field}
                                            controlRef={ref}
                                            value={field.value?.toString() ?? ''}
                                            className={b('output-chunk-max-size')}
                                            placeholder={formatNumber(1_000_000)}
                                            validationState={
                                                errors.outputChunkMaxSize ? 'invalid' : undefined
                                            }
                                            errorMessage={errors.outputChunkMaxSize?.message}
                                            endContent={
                                                <span className={b('postfix')}>
                                                    {i18n('form.output.chunk.max.size.bytes')}
                                                </span>
                                            }
                                        />
                                    )}
                                />
                            </SettingRow>
                        )}
                        <SettingRow name="pragmas" help={i18n('context_query-prefix')}>
                            <Controller
                                name="pragmas"
                                control={control}
                                render={({field}) => (
                                    <TextArea
                                        id="pragmas"
                                        {...field}
                                        className={b('pragmas')}
                                        placeholder="PRAGMA OrderedColumns;"
                                        rows={3}
                                        hasClear
                                        validationState={errors.pragmas ? 'invalid' : undefined}
                                        errorMessage={errors.pragmas?.message}
                                        errorPlacement="inside"
                                    />
                                )}
                            />
                        </SettingRow>
                        <div className={b('dialog-row')}>
                            <Controller
                                name="timeout"
                                control={control}
                                render={({field}) => (
                                    <QuerySettingsTimeout
                                        id="timeout"
                                        controlRef={field.ref}
                                        value={field.value as string | number | null | undefined}
                                        onChange={field.onChange}
                                        onToggle={(enabled) => field.onChange(enabled ? '' : null)}
                                        validationState={errors.timeout ? 'invalid' : undefined}
                                        errorMessage={errors.timeout?.message}
                                        isDisabled={!isStreamingSupportedForMode(queryMode)}
                                    />
                                )}
                            />
                        </div>
                    </div>
                </Disclosure>
            </SettingsFields>
            <Dialog.Footer
                textButtonApply={i18n('button-done')}
                textButtonCancel={i18n('button-cancel')}
                onClickButtonCancel={onClose}
                propsButtonApply={{
                    type: 'submit',
                    className: BRAND_BUTTON_CLASS,
                    loading: recovery.status === 'reading',
                }}
                renderButtons={(buttonApply, buttonCancel) => (
                    <div className={b('buttons-container')}>
                        <Button
                            href="https://ydb.tech/docs"
                            target="_blank"
                            view="outlined"
                            size="l"
                        >
                            {i18n('docs')}
                        </Button>
                        <div className={b('main-buttons')}>
                            {buttonCancel}
                            {buttonApply}
                        </div>
                    </div>
                )}
            />
        </form>
    );
}
