import React from 'react';
import { JOB_STATUSES, isJobFinished, jobs } from '../../../../services';
import { useResource } from '../../../../hooks/useResource';
import { resources } from '../../../../redux/resources';
import { formatDate, shortId } from '../../../../utils/format';
import { FilterSelect, ResourceList } from '../../../ResourceList';
import { ShareWithGroup } from '../../../ShareWithGroup';
import { Modal, ProgressBar, StatusText, confirmed } from '../../../ui';
import { useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';
import { useProjectOptions } from '../../projectOptions';
import { JobDetails } from './JobDetails';
import { JobForm } from './JobForm';

const LIST_POLL_MS = 10000;

const formatExecutors = (executors) => {
    if (!Array.isArray(executors) || executors.length === 0) return '-';
    return executors
        .map((exec) => {
            const gpuCount = exec.gpu_uuids?.length || 0;
            return gpuCount > 0 ? `${exec.server_name} (${gpuCount} GPU)` : exec.server_name;
        })
        .join(', ');
};

const columns = [
    { label: 'Job', value: (job) => shortId(job.id) },
    { label: 'Workload', value: (job) => job.workload_type },
    { label: 'Status', value: (job) => job.status, render: (job) => <StatusText status={job.status} /> },
    {
        label: 'Executor',
        value: (job) => formatExecutors(job.executors),
        render: (job) => {
            const execs = job.executors || [];
            if (!execs.length) return <span className="executor-empty">-</span>;
            return (
                <div className="executor-tags">
                    {execs.map((exec) => (
                        <span key={exec.server_id} className={`executor-tag${exec.active ? ' is-active' : ''}`}>
                            {exec.server_name}
                            {exec.gpu_uuids?.length > 0 ? ` · ${exec.gpu_uuids.length} GPU` : ''}
                        </span>
                    ))}
                </div>
            );
        },
    },
    {
        label: 'Progress',
        value: (job) => job.progress,
        render: (job) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <ProgressBar value={job.progress} />
                {job.stage && (
                    <span className="xg-help" style={{ fontSize: '0.75rem' }} title={job.stage}>
                        {job.stage}
                    </span>
                )}
            </div>
        ),
    },
    { label: 'Created', value: (job) => formatDate(job.created_at) },
];

const JobsDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.jobs, { selectedId, pollMs: LIST_POLL_MS });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const status = list.query.filters.status || '';
    const projectOptions = useProjectOptions();

    const cancel = run(async (job) => {
        if (!confirmed(`Cancel job ${shortId(job.id)}?`)) return null;
        list.upserted(await jobs.cancel(job.id));
        return `Job ${shortId(job.id)} cancelled`;
    });

    const actions = (job) => [
        { label: 'Cancel', className: 'delete-button', onClick: cancel, disabled: isJobFinished(job) },
        { label: 'Share', onClick: () => open('share', job) },
    ];

    const filters = (
        <>
            <FilterSelect resource={list} name="status" options={JOB_STATUSES} allLabel="All statuses" label="Filter by status" />
            {projectOptions.options.length > 0 && (
                <FilterSelect
                    resource={list}
                    name="project_id"
                    options={projectOptions.options}
                    allLabel="All projects"
                    label="Filter by project"
                />
            )}
        </>
    );

    return (
        <>
            <ResourceList
                title="Jobs"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                toolbar={filters}
                renderDetails={(job) => <JobDetails key={job.id} jobId={job.id} onCancel={cancel} onChange={list.upserted} />}
                onCreate={() => open('create')}
                createLabel="New Job"
                emptyText={status ? `No ${status} jobs.` : 'No jobs yet.'}
                emptyIcon="fa-list-check"
                emptyHint={status ? undefined : 'Submit one to put your GPU nodes to work.'}
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'create' && (
                        <JobForm
                            onSubmitted={(job) => {
                                close();
                                list.refresh();
                                select(job.id);
                            }}
                        />
                    )}
                    {modal.type === 'share' && <ShareWithGroup kind="jobs" objectId={modal.item.id} objectName={`job ${shortId(modal.item.id)}`} />}
                </Modal>
            )}
        </>
    );
};

export default JobsDashboard;
