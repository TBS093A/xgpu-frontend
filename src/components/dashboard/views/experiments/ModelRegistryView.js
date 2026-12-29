// Model registry: standardized on <ResourceList> backed by GET /models/v1/families.
// Click any family row to inspect immutable versions, register new versions, promote stages, and trace lineage.
import React, { useCallback, useMemo } from 'react';
import { modelRegistry } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { useClientResource } from '../../../../hooks/useClientResource';
import { formatDate, shortId } from '../../../../utils/format';
import { DataTable } from '../../../DataTable';
import { ResourceList } from '../../../ResourceList';
import { AsyncContent, Badge, CopyButton, DetailRows, Modal, confirmed } from '../../../ui';
import { useDashboard, useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';
import { useProjectNames } from '../../projectOptions';
import { FamilyForm, PromoteForm, VersionForm } from './ExperimentForms';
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

function FamilyDetails({ family, projectName, onVersion }) {
    const { modal, open, close } = useModal();
    const versions = [...(family.versions || [])].sort((a, b) => b.version - a.version);

    return (
        <>
            <h3>{family.name}</h3>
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
            {family.model_card && <pre className="code-block model-card">{family.model_card}</pre>}
            <div className="details-toolbar">
                <h4>Versions</h4>
                <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => open('register')}>
                    <i className="fas fa-plus" aria-hidden="true" /> Register version
                </button>
            </div>
            <DataTable
                columns={[
                    { label: 'Version', render: (version) => `v${version.version}` },
                    { label: 'Stage', render: (version) => <StageBadge stage={version.stage} /> },
                    { label: 'Aliases', render: (version) => tagList(version.aliases) },
                    { label: 'Digest', render: (version) => <code title={version.artifact_digest}>{short(version.artifact_digest)}</code> },
                    { label: 'Source run', render: (version) => (version.source_run_id ? shortId(version.source_run_id) : '-') },
                ]}
                rows={versions}
                actions={(version) => [
                    { label: 'Promote', onClick: () => open('promote', version) },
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
                            version={modal.item}
                            onPromoted={(promoted) => {
                                onVersion(family, { ...modal.item, ...promoted });
                                close();
                            }}
                        />
                    )}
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
                    <FamilyDetails key={family.id} family={family} projectName={projectName} onVersion={upsertVersion} />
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
