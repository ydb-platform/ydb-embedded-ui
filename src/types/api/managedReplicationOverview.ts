import {z} from 'zod';

const replicationPhase = z.enum([
    'CREATING',
    'CONFIGURED',
    'SWITCHING',
    'SWITCHED',
    'DELETING',
    'NEEDS_ATTENTION',
    'PHASE_UNSPECIFIED',
]);

export const managedReplicationOverviewSchema = z
    .object({
        replication: z
            .object({
                role: z.enum(['SOURCE', 'DESTINATION']),
                phase: replicationPhase.catch('PHASE_UNSPECIFIED'),
                confirmed_route: z
                    .object({
                        relation: z.enum(['FROM_THIS_DATABASE', 'TO_THIS_DATABASE']),
                        observed_at: z.string().datetime({offset: true}),
                    })
                    .optional()
                    .catch(undefined),
            })
            .optional(),
    })
    .strict();

export type ManagedReplicationOverview = z.infer<typeof managedReplicationOverviewSchema>;
export type ReplicationPhase = z.infer<typeof replicationPhase>;
