import React, { useEffect, useState } from 'react';
import { isJobFinished, jobs, models3d, servers } from '../../../services';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatBytes } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { FileDrop } from '../../forms/FileDrop';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { ThreeDViewer } from '../../ThreeDViewer';
import { DetailRows, Modal } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { StorageSummaryBar } from '../StorageSummaryBar';
import { RenameForm, UploadProgress, baseName, deleteAction, useActionRunner, useModal, useUpload } from '../common';
import { JobForm } from './jobs/JobForm';

const MODEL_HELP = 'Supported for live browser 3D preview: .glb, .gltf, .obj, .stl, .ply (mesh & COLMAP point clouds), .splat (Gaussian splatting), and .blend (via GLB export). Blender rendering needs .blend.';
const isBlendModel = (model) => (model?.extension || '').toLowerCase().replace(/^\./, '') === 'blend';
const isGltfModel = (model) => ['glb', 'gltf'].includes((model?.extension || '').toLowerCase().replace(/^\./, ''));

function UploadModelForm({ onUploaded }) {
    const form = useForm({ name: '' }, validator({ name: [rules.required] }));
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const pick = (picked) => {
        setFiles(picked);
        if (!form.values.name && picked[0]) form.setValue('name', baseName(picked[0].name));
    };

    const send = async () =>
        onUploaded(await upload((onProgress) => models3d.upload({ name: form.values.name.trim(), file: files[0] }, onProgress)));

    return (
        <Form title="UPLOAD 3D MODEL" onSubmit={send} submitLabel="UPLOAD" disabled={!form.isValid || !files.length}>
            <Field {...form.field('name')} label="NAME" />
            <FileDrop name="model" label="FILE" files={files} onChange={pick} />
            <div className="field-help">{MODEL_HELP}</div>
            <UploadProgress value={progress} />
        </Form>
    );
}

function NewVersionForm({ model, onUploaded }) {
    const form = useForm({ version: '' });
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const send = async () => {
        const version = form.values.version.trim();
        onUploaded(await upload((onProgress) => models3d.uploadVersion(model.id, { file: files[0], version }, onProgress)));
    };

    return (
        <Form title={`NEW VERSION OF ${model.name}`} onSubmit={send} submitLabel="UPLOAD" disabled={!files.length}>
            <Field {...form.field('version')} label="VERSION" placeholder={`next after ${model.version}`} />
            <FileDrop name="version" label="FILE" files={files} onChange={setFiles} />
            <UploadProgress value={progress} />
        </Form>
    );
}

const columns = [
    { label: 'Name', value: (model) => model.name },
    { label: 'Version', value: (model) => model.version },
    { label: 'Type', value: (model) => model.extension },
    { label: 'Size', value: (model) => formatBytes(model.size_bytes ?? model.size) },
];

const ThreeDModelsDashboard = () => {
    const [selectedId, select] = useSelection();
    const { open: openView } = useDashboard();
    const list = useResource(resources.models3d, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const [availability, setAvailability] = useState(null);
    const [previewingId, setPreviewingId] = useState(null);
    const [storageReload, setStorageReload] = useState(0);

    useEffect(() => {
        let active = true;
        servers
            .availability()
            .then((data) => {
                if (active) setAvailability(data);
            })
            .catch(() => {
                if (active) setAvailability({ online_workers: 0, capabilities: {} });
            });
        return () => {
            active = false;
        };
    }, [list.items.length]);

    const capCount = (name) => availability?.capabilities?.[name] || 0;
    const renderWorkers = capCount('blender-render');
    const syntheticWorkers = capCount('blender-synthetic');
    const gltfWorkers = capCount('gltf-preview');

    const renderState = (model) => {
        if (isBlendModel(model)) {
            return renderWorkers > 0
                ? { workload: 'blender-render', disabled: false, title: `Start a blender-render job (${renderWorkers} online worker${renderWorkers === 1 ? '' : 's'})` }
                : { workload: 'blender-render', disabled: true, title: 'No online render worker (blender-render) available for your account' };
        }
        if (isGltfModel(model)) {
            return gltfWorkers > 0
                ? { workload: 'gltf-preview', disabled: false, title: `Render turntable preview (${gltfWorkers} online worker${gltfWorkers === 1 ? '' : 's'})` }
                : { workload: 'gltf-preview', disabled: true, title: 'No online glTF preview worker (gltf-preview) available for your account' };
        }
        return { workload: 'blender-render', disabled: true, title: 'Rendering requires a .blend (or .glb/.gltf) file' };
    };

    const download = run(async (model) => {
        window.open(model.download_url || (await models3d.downloadUrl(model.id)), '_blank', 'noopener');
    });

    const generatePreview = run(async (model) => {
        setPreviewingId(model.id);
        try {
            const res = await models3d.generatePreview(model.id);
            for (let step = 0; step < 45; step += 1) {
                await new Promise((resolve) => setTimeout(resolve, 1500));
                const job = await jobs.get(res.job_id);
                if (isJobFinished(job.status)) {
                    if (job.status !== 'SUCCEEDED') {
                        throw new Error(job.error || `Preview export ${job.status.toLowerCase()}`);
                    }
                    await list.fetchDetail(model.id);
                    setStorageReload((n) => n + 1);
                    return `3D preview generated for ${model.name}`;
                }
            }
            return `Preview export job ${res.job_id.slice(0, 8)} is still running in Jobs.`;
        } finally {
            setPreviewingId(null);
        }
    });

    const uploaded = (model) => {
        close();
        list.refresh();
        setStorageReload((n) => n + 1);
        select(model.id);
    };

    const actions = (model) => {
        const rs = renderState(model);
        const listActions = [
            {
                label: 'Render',
                icon: 'fa-film',
                disabled: rs.disabled,
                title: rs.title,
                onClick: () => open('render', { model, workload: rs.workload }),
            },
            ...(isBlendModel(model)
                ? [
                      {
                          label: 'Synthetic data',
                          icon: 'fa-cubes',
                          disabled: syntheticWorkers === 0,
                          title:
                              syntheticWorkers > 0
                                  ? `Generate synthetic dataset (${syntheticWorkers} online worker${syntheticWorkers === 1 ? '' : 's'})`
                                  : 'No online render worker (blender-synthetic) available for your account',
                          onClick: () => open('render', { model, workload: 'blender-synthetic' }),
                      },
                  ]
                : []),
            { label: 'Download', icon: 'fa-download', onClick: download },
            { label: 'New version', icon: 'fa-code-branch', onClick: () => open('version', model) },
            { label: 'Rename', icon: 'fa-pen', onClick: () => open('rename', model) },
            { label: 'Share', icon: 'fa-share-nodes', onClick: () => open('share', model) },
            {
                label: 'Delete',
                icon: 'fa-trash',
                className: 'delete-button',
                onClick: run(async (item) => {
                    const msg = await deleteAction(list, { label: '3D model', selectedId, select })(item);
                    setStorageReload((n) => n + 1);
                    return msg;
                }),
            },
        ];
        return listActions;
    };

    const renderDetails = (model) => {
        const rs = renderState(model);
        const blend = isBlendModel(model);
        return (
            <>
                <h3>3D Model Details</h3>
                <ThreeDViewer
                    url={model.preview_url}
                    extension={model.preview_extension || model.extension}
                    modelName={model.name}
                    isBlend={blend}
                    canGeneratePreview={renderWorkers > 0}
                    previewDisabledReason={
                        renderWorkers === 0
                            ? 'No online render worker (blender-render) available for your account'
                            : ''
                    }
                    generatingPreview={previewingId === model.id}
                    onGeneratePreview={blend ? () => generatePreview(model) : null}
                />
                <DetailRows
                    rows={[
                        ['ID', model.id],
                        ['Name', model.name],
                        ['Version', model.version],
                        ['File type', model.extension],
                        ['Size', formatBytes(model.size_bytes ?? model.size)],
                        ['Storage path', model.path],
                    ]}
                />
                <div className="action-buttons details-actions">
                    <button
                        type="button"
                        className="create-button"
                        disabled={rs.disabled}
                        title={rs.title}
                        onClick={() => open('render', { model, workload: rs.workload })}
                    >
                        <i className={`fas ${rs.disabled ? 'fa-lock' : 'fa-film'}`} aria-hidden="true" /> Render
                    </button>
                    {blend && (
                        <button
                            type="button"
                            className="update-button"
                            disabled={syntheticWorkers === 0}
                            title={
                                syntheticWorkers > 0
                                    ? 'Generate synthetic training dataset'
                                    : 'No online render worker (blender-synthetic) available for your account'
                            }
                            onClick={() => open('render', { model, workload: 'blender-synthetic' })}
                        >
                            <i className={`fas ${syntheticWorkers === 0 ? 'fa-lock' : 'fa-cubes'}`} aria-hidden="true" /> Synthetic Data
                        </button>
                    )}
                    <button type="button" className="update-button" onClick={() => download(model)}>
                        <i className="fas fa-download" aria-hidden="true" /> Download
                    </button>
                </div>
                {rs.disabled && (
                    <p className="field-help">
                        <i className="fas fa-lock" aria-hidden="true" /> {rs.title}
                    </p>
                )}
            </>
        );
    };

    return (
        <>
            <StorageSummaryBar section="models_3d" reloadKey={list.items.length + storageReload} />
            <ResourceList
                title="3D Models"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={renderDetails}
                onCreate={() => open('upload')}
                createLabel="Upload 3D Model"
                createIcon="fa-upload"
                emptyText="No 3D models yet. Upload one to render it."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'upload' && <UploadModelForm onUploaded={uploaded} />}
                    {modal.type === 'version' && <NewVersionForm model={modal.item} onUploaded={uploaded} />}
                    {modal.type === 'render' && (
                        <JobForm
                            initial={{
                                workload: modal.item.workload,
                                params: { model_id: modal.item.model.id },
                            }}
                            onSubmitted={(job) => {
                                close();
                                openView('jobs', job.id);
                            }}
                        />
                    )}
                    {modal.type === 'rename' && (
                        <RenameForm
                            title="RENAME 3D MODEL"
                            initialName={modal.item.name}
                            onRename={async (name) => {
                                await list.update(modal.item.id, { name });
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'share' && (
                        <ShareWithGroup kind="models3d" objectId={modal.item.id} objectName={modal.item.name} />
                    )}
                </Modal>
            )}
        </>
    );
};

export default ThreeDModelsDashboard;
