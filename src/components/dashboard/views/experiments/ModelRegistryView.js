// Model registry: standardized on <ResourceList> backed by GET /models/v1/families.
// Click any family row to inspect immutable versions, register new versions, promote stages, and trace lineage.
import React, { useCallback, useMemo, useState } from 'react';
import { modelRegistry } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { useClientResource } from '../../../../hooks/useClientResource';
import { formatDate, shortId } from '../../../../utils/format';
import { formatMetricValue, metricLabel } from '../../../../utils/metricsFormat';
import { DataTable } from '../../../DataTable';
import { ResourceList } from '../../../ResourceList';
import { AsyncContent, Badge, CopyButton, DetailRows, Message, Modal, confirmed } from '../../../ui';
import { MarkdownView } from '../../../ui/MarkdownView';
import { useDashboard, useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';
import { useProjectNames } from '../../projectOptions';
import { DeployVersionForm, FamilyForm, FamilyPolicyForm, PromoteForm, VersionForm } from './ExperimentForms';
import { tagList } from './RecentWorkspace';

const STAGE_TONES = { STAGING: 'queued', PRODUCTION: 'success', ARCHIVED: 'neutral' };
const StageBadge = ({ stage }) => <Badge tone={STAGE_TONES[stage] || 'neutral'}>{stage}</Badge>;

const short = (digest) => (digest && digest.length > 22 ? `${digest.slice(0, 22)}…` : digest);

function Lineage({ versionId }) {
    const { open } = useDashboard();
    const state = useAsync(() => modelRegistry.lineage(versionId), [versionId]);
    return (
        <>
            <h2>Lineage</h2>
            <AsyncContent state={state}>
                {({ model_version: version, source_run: run, base_model_version: base }) => (
                    <DetailRows
                        rows={[
                            ['Family', version.family_name],
                            ['Version', `v${version.version}`],
                            ['Stage', <StageBadge stage={version.stage} />],
                            ['Aliases', tagList(version.aliases)],
                            ['Artifact', <code>{version.artifact_uri}</code>],
                            ['Digest', <code>{version.artifact_digest}</code>],
                            ['Fine-tuned from', base ? `version ${base.version} (${short(base.artifact_digest)})` : 'nothing (trained from scratch)'],
                            [
                                'Source run',
                                run ? (
                                    <button type="button" className="link-button" onClick={() => open('experiments', run.experiment_id)}>
                                        {shortId(run.id)} of experiment {shortId(run.experiment_id)}
                                    </button>
                                ) : (
                                    'not recorded'
                                ),
                            ],
                            ['Dataset version', run?.dataset_version_id || undefined],
                        ]}
                    />
                )}
            </AsyncContent>
        </>
    );
}

const VERSION_METRIC_KEYS = [
    'cluster_tokens_per_second',
    'avg_decode_tokens_per_second',
    'avg_tokens_per_second',
    'latency_p50_ms',
    'ttft_p50_ms',
    'peak_vram_mb',
    'eval_loss',
    'loss',
];

function VersionMetricsSummary({ version }) {
    const metrics = version?.source_run?.summary_metrics || {};
    const keys = [
        ...VERSION_METRIC_KEYS.filter((k) => metrics[k] != null),
        ...Object.keys(metrics).filter((k) => !VERSION_METRIC_KEYS.includes(k) && metrics[k] != null),
    ].slice(0, 3);
    if (!keys.length) return <span className="xg-help">-</span>;
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {keys.map((k) => (
                <span
                    key={k}
                    style={{
                        fontSize: '0.74rem',
                        padding: '2px 6px',
                        borderRadius: 5,
                        background: 'rgba(148,163,184,0.12)',
                    }}
                >
                    <span style={{ opacity: 0.7 }}>{metricLabel(k)}:</span>{' '}
                    <strong>{formatMetricValue(k, metrics[k], { compact: true })}</strong>
                </span>
            ))}
        </div>
    );
}

function PromotionHistoryModal({ family, version }) {
    const history = [...(version.promotion_history || [])].reverse();
    return (
        <>
            <h2>
                Promotion History — {family.name} v{version.version}
            </h2>
            {!history.length ? (
                <p className="xg-help">No stage transitions recorded yet (still in initial {version.stage} stage).</p>
            ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                    {history.map((entry, idx) => (
                        <div
                            key={`${entry.at || idx}-${idx}`}
                            style={{
                                padding: '10px 12px',
                                borderRadius: 8,
                                border: '1px solid rgba(255,255,255,0.12)',
                                background: 'rgba(255,255,255,0.02)',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                                <StageBadge stage={entry.from_stage} />
                                <span>→</span>
                                <StageBadge stage={entry.to_stage} />
                                {entry.alias && <Badge tone="info">@{entry.alias}</Badge>}
                                {entry.gate_overridden && <Badge tone="warning">Gate Overridden</Badge>}
                                <span className="xg-help" style={{ marginLeft: 'auto' }}>
                                    {entry.at ? formatDate(entry.at) : ''}
                                </span>
                            </div>
                            <div style={{ fontSize: '0.82rem', opacity: 0.8 }}>
                                Actor: <code>{entry.by || 'unknown'}</code>
                            </div>
                            {entry.note && <div style={{ marginTop: 4, fontSize: '0.86rem' }}>{entry.note}</div>}
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}

function FamilyDetails({ family, projectName, onVersion, onFamilyUpdated }) {
    const { open: openView } = useDashboard();
    const { modal, open, close } = useModal();
    const [deployedInfo, setDeployedInfo] = useState(null);
    const versions = [...(family.versions || [])].sort((a, b) => b.version - a.version);

    return (
        <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <h3 style={{ margin: 0 }}>{family.name}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Badge tone={family.require_eval_gate ? 'success' : 'neutral'}>
                        {family.require_eval_gate ? 'Hard Eval Gate' : 'Advisory Gate'}
                    </Badge>
                    <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => open('policy')}>
                        <i className="fas fa-shield-halved" aria-hidden="true" /> Policy &amp; Card
                    </button>
                </div>
            </div>
            <DetailRows
                rows={[
                    [
                        'ID',
                        <span className="inline-copy">
                            {family.id} <CopyButton text={family.id} />
                        </span>,
                    ],
                    ['Project', projectName(family.project_id)],
                    ['Framework', family.framework],
                    ['License', family.license || undefined],
                    ['Created', family.created_at ? formatDate(family.created_at) : undefined],
                ]}
            />
            {family.model_card && (
                <div
                    className="model-card"
                    style={{
                        border: '1px solid var(--xg-border, rgba(255,255,255,0.12))',
                        borderRadius: 10,
                        padding: '12px 14px',
                        margin: '10px 0 14px',
                        background: 'rgba(255,255,255,0.02)',
                    }}
                >
                    <MarkdownView text={family.model_card} />
                </div>
            )}
            {deployedInfo && (
                <Message kind="success" onClose={() => setDeployedInfo(null)}>
                    {deployedInfo.mode === 'canary_revision'
                        ? `Added canary revision #${deployedInfo.revision_number} on endpoint "${deployedInfo.endpoint_name}". `
                        : `Deployed endpoint "${deployedInfo.endpoint_name}". `}
                    <button
                        type="button"
                        className="link-button"
                        onClick={() => openView('serving', deployedInfo.endpoint_id)}
                    >
                        Open in Serving →
                    </button>
                </Message>
            )}
            <div className="details-toolbar">
                <h4>Versions</h4>
                <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => open('register')}>
                    <i className="fas fa-plus" aria-hidden="true" /> Register version
                </button>
            </div>
            <DataTable
                columns={[
                    { label: 'Version', render: (version) => <strong>v{version.version}</strong> },
                    { label: 'Stage', render: (version) => <StageBadge stage={version.stage} /> },
                    { label: 'Aliases', render: (version) => tagList(version.aliases) },
                    { label: 'Metrics', render: (version) => <VersionMetricsSummary version={version} /> },
                    { label: 'Digest', render: (version) => <code title={version.artifact_digest}>{short(version.artifact_digest)}</code> },
                    {
                        label: 'Source run',
                        render: (version) =>
                            version.source_run ? (
                                <button
                                    type="button"
                                    className="link-button"
                                    onClick={() => openView('experiments', version.source_run.experiment_id)}
                                >
                                    {version.source_run.name || shortId(version.source_run.id)}
                                </button>
                            ) : version.source_run_id ? (
                                shortId(version.source_run_id)
                            ) : (
                                '-'
                            ),
                    },
                ]}
                rows={versions}
                actions={(version) => [
                    { label: 'Deploy', onClick: () => open('deploy', version) },
                    { label: 'Promote', onClick: () => open('promote', version) },
                    { label: 'History', onClick: () => open('history', version) },
                    { label: 'Lineage', onClick: () => open('lineage', version) },
                ]}
                empty={{
                    icon: 'fa-cube',
                    title: 'No versions registered here yet.',
                    text: 'Register the artifact of a trained run; it starts in STAGING.',
                }}
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'register' && (
                        <VersionForm
                            familyId={family.id}
                            onRegistered={(version) => {
                                onVersion(family, version);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'promote' && (
                        <PromoteForm
                            family={family}
                            version={modal.item}
                            onPromoted={(promoted) => {
                                onVersion(family, { ...modal.item, ...promoted });
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'policy' && (
                        <FamilyPolicyForm
                            family={family}
                            onUpdated={(updated) => {
                                onFamilyUpdated(updated);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'deploy' && (
                        <DeployVersionForm
                            family={family}
                            version={modal.item}
                            onDeployed={(info) => {
                                close();
                                setDeployedInfo(info);
                            }}
                        />
                    )}
                    {modal.type === 'history' && <PromotionHistoryModal family={family} version={modal.item} />}
                    {modal.type === 'lineage' && <Lineage versionId={modal.item.id} />}
                </Modal>
            )}
        </>
    );
}

const ModelRegistryDashboard = () => {
    const [selectedId, select] = useSelection();
    const projectName = useProjectNames();
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const fetcher = useCallback(
        (filters) =>
            modelRegistry
                .listFamilies(filters?.project_id ? { project_id: Number(filters.project_id) } : {})
                .then((res) => res.families || []),
        [],
    );
    const resource = useClientResource(fetcher, { selectedId, initialLimit: 10 });

    const upsertVersion = (family, version) => {
        const nextVersions = [version, ...(family.versions || []).filter((other) => other.id !== version.id)];
        resource.upserted({ ...family, versions: nextVersions, version_count: nextVersions.length });
        resource.refresh();
    };

    const removeFamily = run(async (family) => {
        if (!confirmed(`Delete model family "${family.name}" and its ${family.version_count || 0} version(s)?`)) return null;
        await modelRegistry.removeFamily(family.id);
        resource.removed(family.id);
        if (String(selectedId) === String(family.id)) select(null);
        return `Deleted model family ${family.name}`;
    });

    const columns = useMemo(
        () => [
            { label: 'Family', value: (family) => family.name, render: (family) => <strong>{family.name}</strong> },
            { label: 'Project', value: (family) => projectName(family.project_id) },
            { label: 'Framework', value: (family) => family.framework },
            {
                label: 'Versions',
                value: (family) => (family.versions || []).length,
                render: (family) => <Badge tone={(family.versions || []).length ? 'info' : 'neutral'}>{(family.versions || []).length}</Badge>,
            },
            {
                label: 'Production',
                value: (family) => {
                    const live = (family.versions || []).find((v) => v.stage === 'PRODUCTION');
                    return live ? `v${live.version}` : '';
                },
                render: (family) => {
                    const live = (family.versions || []).find((version) => version.stage === 'PRODUCTION');
                    return live ? <Badge tone="success">v{live.version}</Badge> : '-';
                },
            },
        ],
        [projectName],
    );

    return (
        <>
            <ResourceList
                title="Model Registry"
                resource={resource}
                notice={notice}
                columns={columns}
                actions={(family) => [{ label: 'Delete', className: 'delete-button', onClick: removeFamily }]}
                selectedId={selectedId}
                onSelect={select}
                onCreate={() => open('create')}
                createLabel="New family"
                emptyText="No model families yet."
                emptyIcon="fa-cubes"
                emptyHint="Version trained models, promote them to production and trace where they came from."
                renderDetails={(family) => (
                    <FamilyDetails
                        key={family.id}
                        family={family}
                        projectName={projectName}
                        onVersion={upsertVersion}
                        onFamilyUpdated={(updated) => {
                            resource.upserted(updated);
                            resource.refresh();
                        }}
                    />
                )}
            />
            {modal && (
                <Modal onClose={close} label="New model family">
                    <FamilyForm
                        onCreated={(family) => {
                            resource.upserted({ ...family, versions: [], version_count: 0 });
                            close();
                            select(family.id);
                            resource.refresh();
                        }}
                    />
                </Modal>
            )}
        </>
    );
};

export default ModelRegistryDashboard;
