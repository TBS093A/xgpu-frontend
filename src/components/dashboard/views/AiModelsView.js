import React, { useEffect, useRef, useState } from 'react';
import { aiModels } from '../../../services';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { rules, validator } from '../../../utils/validation';
import { FileDrop } from '../../forms/FileDrop';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { DetailRows, Modal, StatusText } from '../../ui';
import { useSelection } from '../DashboardContext';
import {
    RenameForm,
    UploadProgress,
    deleteAction,
    useActionRunner,
    useModal,
    useCanManage,
    useUpload,
} from '../common';

const ACTIVE_PULL_STATUSES = new Set(['PENDING', 'RUNNING']);

function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
    }
    return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function splitPatterns(raw) {
    return raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

function CreateAiModelForm({ onCreated }) {
    const form = useForm({ name: '', is_public: false }, validator({ name: [rules.required] }));
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const create = async () => {
        const { name, is_public } = form.values;
        onCreated(await upload((onProgress) => aiModels.createWithFiles({ name: name.trim(), is_public, files }, onProgress)));
    };

    return (
        <Form title="NEW AI MODEL" onSubmit={create} submitLabel="CREATE" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" />
            <Field {...form.field('is_public')} type="checkbox" label="Public (every user can see and use it)" />
            <FileDrop name="ai-files" label="FILES" files={files} onChange={setFiles} multiple folder />
            <UploadProgress value={progress} />
        </Form>
    );
}

function PullHuggingFaceForm({ onPulled }) {
    const form = useForm(
        {
            repo_id: '',
            name: '',
            revision: 'main',
            allow_patterns: '',
            ignore_patterns: '',
            hf_token: '',
            is_public: false,
        },
        validator({ repo_id: [rules.required] }),
    );

    const submit = async () => {
        const { repo_id, name, revision, allow_patterns, ignore_patterns, hf_token, is_public } = form.values;
        const payload = {
            repo_id: repo_id.trim(),
            revision: revision.trim() || 'main',
            is_public,
            background: true,
        };
        if (name.trim()) payload.name = name.trim();
        const allow = splitPatterns(allow_patterns);
        const ignore = splitPatterns(ignore_patterns);
        if (allow.length) payload.allow_patterns = allow;
        if (ignore.length) payload.ignore_patterns = ignore;
        if (hf_token.trim()) payload.hf_token = hf_token.trim();

        const result = await aiModels.pullHuggingFace(payload);
        onPulled(result);
    };

    return (
        <Form title="PULL FROM HUGGING FACE" onSubmit={submit} submitLabel="START PULL" disabled={!form.isValid}>
            <Field
                {...form.field('repo_id')}
                label="REPOSITORY ID"
                placeholder="Qwen/Qwen2.5-0.5B-Instruct"
                hint="Model repo on huggingface.co (owner/model). Files stream directly into xGPU storage."
            />
            <Field {...form.field('name')} label="DISPLAY NAME (OPTIONAL)" placeholder="Defaults to repository ID" />
            <Field {...form.field('revision')} label="REVISION" placeholder="main" />
            <Field
                {...form.field('allow_patterns')}
                label="ALLOW PATTERNS (OPTIONAL)"
                placeholder="*.safetensors, *.json, tokenizer*"
                hint="Comma-separated globs. Leave blank to pull PyTorch/safetensors files automatically."
            />
            <Field
                {...form.field('ignore_patterns')}
                label="IGNORE PATTERNS (OPTIONAL)"
                placeholder="*.bin, *.onnx"
            />
            <Field
                {...form.field('hf_token')}
                type="password"
                label="HF ACCESS TOKEN (OPTIONAL)"
                placeholder="hf_..."
                hint="Only needed for gated or private repos. Never stored or logged."
            />
            <Field {...form.field('is_public')} type="checkbox" label="Public (every user can see and use it)" />
        </Form>
    );
}

function ModelPullsSection({ modelId, onPullFinished }) {
    const [pulls, setPulls] = useState([]);
    const onFinishedRef = useRef(onPullFinished);
    onFinishedRef.current = onPullFinished;

    useEffect(() => {
        let cancelled = false;
        let timerId = null;
        let hadActive = false;

        const poll = async () => {
            try {
                const rows = await aiModels.listPulls(modelId);
                if (cancelled) return;
                setPulls(rows);
                const active = rows.some((row) => ACTIVE_PULL_STATUSES.has(row.status));
                if (hadActive && !active) onFinishedRef.current?.();
                hadActive = active;
                if (active) timerId = window.setTimeout(poll, 2500);
            } catch {
                // Non-fatal: model detail itself remains usable even if pull history fails to load.
            }
        };

        poll();
        return () => {
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [modelId]);

    if (pulls.length === 0) return null;

    return (
        <>
            <h3>Hugging Face Pulls</h3>
            <ul className="file-list">
                {pulls.map((pull) => (
                    <li key={pull.id}>
                        <StatusText status={pull.status} /> <strong>{pull.repo_id}</strong>@{pull.revision} —{' '}
                        {pull.files_done}/{pull.files_total} files ({formatBytes(pull.bytes_downloaded)})
                        {pull.error && <div className="form-error">{pull.error}</div>}
                    </li>
                ))}
            </ul>
        </>
    );
}

function UploadFilesForm({ model, onUploaded }) {
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const send = async () => {
        await upload((onProgress) => aiModels.uploadFiles(model, files, onProgress));
        setFiles([]);
        onUploaded();
        return `${files.length} file(s) uploaded`;
    };

    return (
        <Form title="UPLOAD FILES" onSubmit={send} submitLabel="UPLOAD" disabled={!files.length} className="inline-form">
            <FileDrop name={`ai-files-${model.id}`} files={files} onChange={setFiles} multiple folder />
            <UploadProgress value={progress} />
        </Form>
    );
}

const fileName = (model, key) => (key.startsWith(model.path) ? key.slice(model.path.length) : key);

const columns = [
    { label: 'Name', value: (model) => model.name },
    { label: 'Visibility', value: (model) => (model.is_public ? 'Public' : 'Private') },
    { label: 'Owner', value: (model) => `user #${model.user_id}` },
];

const AIModelsDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.aiModels, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage();

    const togglePublic = run(async (model) => {
        await list.update(model.id, { is_public: !model.is_public });
        return `${model.name} is now ${model.is_public ? 'private' : 'public'}`;
    });

    const actions = (model) =>
        owns(model)
            ? [
                  { label: model.is_public ? 'Make private' : 'Make public', onClick: togglePublic },
                  { label: 'Rename', onClick: () => open('rename', model) },
                  { label: 'Share', onClick: () => open('share', model) },
                  {
                      label: 'Delete',
                      className: 'delete-button',
                      onClick: run(deleteAction(list, { label: 'AI model', selectedId, select })),
                  },
              ]
            : [{ label: 'Share', onClick: () => open('share', model) }];

    const renderDetails = (model) => (
        <>
            <h3>AI Model Details</h3>
            <DetailRows
                rows={[
                    ['ID', model.id],
                    ['Name', model.name],
                    ['Visibility', model.is_public ? 'Public' : 'Private'],
                    ['Owner', `user #${model.user_id}`],
                    ['Storage prefix', model.path],
                ]}
            />
            <ModelPullsSection modelId={model.id} onPullFinished={() => list.fetchDetail(model.id)} />
            <h3>Files</h3>
            {!model.files ? (
                <p>Loading files...</p>
            ) : model.files.length === 0 ? (
                <p>No files uploaded yet.</p>
            ) : (
                <ul className="file-list">
                    {model.files.map((file) => (
                        <li key={file.key}>
                            <a href={file.url} target="_blank" rel="noopener noreferrer">
                                <i className="fas fa-file" /> {fileName(model, file.key)}
                            </a>
                        </li>
                    ))}
                </ul>
            )}
            {model.upload && <UploadFilesForm model={model} onUploaded={() => list.fetchDetail(model.id)} />}
        </>
    );

    const toolbar = (
        <button type="button" className="refresh-button" onClick={() => open('pull-hf')}>
            <i className="fas fa-cloud-arrow-down" aria-hidden="true" />
            Pull from Hugging Face
        </button>
    );

    return (
        <>
            <ResourceList
                title="AI Models"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={renderDetails}
                toolbar={toolbar}
                onCreate={() => open('create')}
                createLabel="New AI Model"
                emptyText="No AI models yet."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'create' && (
                        <CreateAiModelForm
                            onCreated={(model) => {
                                close();
                                list.refresh();
                                select(model.id);
                            }}
                        />
                    )}
                    {modal.type === 'pull-hf' && (
                        <PullHuggingFaceForm
                            onPulled={({ model }) => {
                                close();
                                list.refresh();
                                select(model.id);
                            }}
                        />
                    )}
                    {modal.type === 'rename' && (
                        <RenameForm
                            title="RENAME AI MODEL"
                            initialName={modal.item.name}
                            onRename={async (name) => {
                                await list.update(modal.item.id, { name });
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'share' && (
                        <ShareWithGroup kind="aiModels" objectId={modal.item.id} objectName={modal.item.name} />
                    )}
                </Modal>
            )}
        </>
    );
};

export default AIModelsDashboard;
