import {Search} from '../../../../components/Search';
import {useDebouncedValue} from '../../../../utils/hooks/useDebouncedValue';
import {useTenantQueryParams} from '../../useTenantQueryParams';
import i18n from '../i18n';

export function HealthcheckFilter({
    visible,
    resetVersion,
}: {
    visible: boolean;
    resetVersion: number;
}) {
    const {issuesFilter, handleIssuesFilterChange} = useTenantQueryParams();
    // Keep the draft and timer alive while the drawer fetches a different address.
    const [value, onChange] = useDebouncedValue<string>({
        value: issuesFilter ?? '',
        onUpdate: handleIssuesFilterChange,
        resetVersion,
    });
    if (!visible) {
        return null;
    }
    return (
        <Search
            debounce={0}
            value={value}
            onChange={onChange}
            placeholder={i18n('description_search-issue')}
            width="250px"
        />
    );
}
