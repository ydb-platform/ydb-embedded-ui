import {getClusterPath} from '../../routes';
import type {PreparedCluster} from '../../store/reducers/clusters/types';
import {createDeveloperUIMonitoringPageHref} from '../../utils/developerUI/developerUI';
import type {ClusterTab} from '../Cluster/utils';

export function calculateClusterPath(row: PreparedCluster, activeTab?: ClusterTab): string {
    const {
        use_embedded_ui: useEmbeddedUi,
        preparedBackend: backend,
        name: clusterName,
        clusterDomain,
        settings,
        clusterExternalName,
    } = row;

    if (useEmbeddedUi && backend) {
        return createDeveloperUIMonitoringPageHref(backend);
    }

    // Empty environment is not a valid route segment, treat it as missing
    const environment = settings?.auth_service || undefined;

    return getClusterPath(
        {
            activeTab,
            environment: clusterDomain ? undefined : environment,
        },
        {
            backend: clusterDomain ? undefined : backend,
            clusterName: clusterDomain && clusterExternalName ? clusterExternalName : clusterName,
        },
        {withBasename: true},
        clusterDomain,
    );
}
