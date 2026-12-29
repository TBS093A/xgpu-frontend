import React, { useCallback, useState } from 'react';
import { datasets } from '../../../services';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatBytes, formatDate, shortId } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { FileDrop } from '../../forms/FileDrop';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { FileListing } from '../../FileListing';
import { ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { DetailRows, Modal, confirmed } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { StorageSummaryBar } from '../StorageSummaryBar';
import {
    RenameForm,
    UploadProgress,
    deleteAction,
    useActionRunner,
    useCanManage,
    useModal,
    useUpload,
} from '../common';

const status = (dataset) => (datasets.isSealed(dataset) ? 'Sealed' : 'Open (uploading)');

function CreateDatasetForm({ onCreated }) {
    const form = useForm(
        { name: '', description: '', is_public: false, seal: true },
        validator({ name: [rules.required] }),
    );
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const create = async () => {
        const { name, description, is_public, seal } = form.values;
        onCreated(
            await upload((onProgress) =>
                datasets.createWithFiles({ name: name.trim(), description: description.trim(), is_public, files, seal }, onProgress),
            ),
        );
    };

    return (
        <Form title="NEW DATASET" onSubmit={create} submitLabel="CREATE" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" />
            <Field {...form.field('description')} label="DESCRIPTION" />
            <Field {...form.field('is_public')} type="checkbox" label="Public (every user can see and use it)" />
            <FileDrop name="dataset-files" label="FILES" files={files} onChange={setFiles} multiple folder />
            <Field
                {...form.field('seal')}
                type="checkbox"
                label="Seal after upload (jobs use only sealed datasets; no files can be added later)"
            />
            <UploadProgress value={progress} />
        </Form>
    );
}

function UploadFilesForm({ dataset, onUploaded }) {
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const send = async () => {
        await upload((onProgress) => datasets.uploadFiles(dataset, files, onProgress));
        setFiles([]);
        onUploaded();
        return `${files.length} file(s) uploaded`;
    };

    return (
        <Form title="UPLOAD FILES" onSubmit={send} submitLabel="UPLOAD" disabled={!files.length} className="inline-form">
            <FileDrop name={`dataset-files-${dataset.id}`} files={files} onChange={setFiles} multiple folder />
            <UploadProgress value={progress} />
        </Form>
    );
}

function DatasetFiles({ dataset, reloadKey }) {
    const load = useCallback((page) => datasets.files(dataset.id, page), [dataset.id]);
    return <FileListing load={load} reloadKey={reloadKey} emptyText="No files uploaded yet." />;
}

const columns = [
    { label: 'Name', value: (dataset) => dataset.name },
    { label: 'Status', value: status },
    { label: 'Files', value: (dataset) => (datasets.isSealed(dataset) ? dataset.file_count : '-') },
    { label: 'Size', value: (dataset) => (dataset.size_bytes != null ? formatBytes(dataset.size_bytes) : '-') },
    { label: 'Visibility', value: (dataset) => (dataset.is_public ? 'Public' : 'Private') },
];

const DatasetsDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.datasets, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage();
    const { open: openView } = useDashboard();
    const [uploads, setUploads] = useState(0);

    const togglePublic = run(async (dataset) => {
        await list.update(dataset.id, { is_public: !dataset.is_public });
        return `${dataset.name} is now ${dataset.is_public ? 'private' : 'public'}`;
    });

    const seal = run(async (dataset) => {
        if (!confirmed(`Seal "${dataset.name}"? No files can be added afterwards.`)) return null;
        const done = await datasets.seal(dataset.id);
        list.refresh();
        list.fetchDetail(dataset.id);
        return `${dataset.name} sealed: ${done.file_count} file(s), ${formatBytes(done.size_bytes)}`;
    });

    const actions = (dataset) =>
        owns(dataset)
            ? [
                  ...(datasets.isSealed(dataset) ? [] : [{ label: 'Seal', onClick: seal }]),
                  { label: dataset.is_public ? 'Make private' : 'Make public', onClick: togglePublic },
                  { label: 'Rename', onClick: () => open('rename', dataset) },
                  { label: 'Share', onClick: () => open('share', dataset) },
                  {
                      label: 'Delete',
                      className: 'delete-button',
                      onClick: run(deleteAction(list, { label: 'Dataset', selectedId, select })),
                  },
              ]
            : [{ label: 'Share', onClick: () => open('share', dataset) }];

    const renderDetails = (dataset) => (
        <>
            <h3>Dataset Details</h3>
            <DetailRows
                rows={[
                    ['ID', dataset.id],
                    ['Name', dataset.name],
                    ['Description', dataset.description || '-'],
                    ['Status', status(dataset)],
                    ...(datasets.isSealed(dataset)
                        ? [
                              ['Sealed', formatDate(dataset.sealed_at)],
                              ['Files', dataset.file_count],
                              ['Size', formatBytes(dataset.size_bytes)],
                          ]
                        : []),
                    ['Visibility', dataset.is_public ? 'Public' : 'Private'],
                    ['Owner', `user #${dataset.user_id}`],
                    [
                        'Made by job',
                        dataset.job_id ? (
                            <button className="link-button" onClick={() => openView('jobs', dataset.job_id)}>
                                {shortId(dataset.job_id)}
                            </button>
                        ) : (
                            'uploaded'
                        ),
                    ],
                    ['Storage prefix', dataset.path],
                ]}
            />
            <DatasetFiles dataset={dataset} reloadKey={uploads} />
            {dataset.upload && (
                <UploadFilesForm dataset={dataset} onUploaded={() => setUploads((count) => count + 1)} />
            )}
        </>
    );

    return (
        <>
            <StorageSummaryBar section="datasets" reloadKey={list.items.length + uploads} />
            <ResourceList
                title="Datasets"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={renderDetails}
                onCreate={() => open('create')}
                createLabel="New Dataset"
                emptyText="No datasets yet. Upload files (HDRIs, images, audio, text) to use them as job input."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'create' && (
                        <CreateDatasetForm
                            onCreated={(dataset) => {
                                close();
                                list.refresh();
                                select(dataset.id);
                            }}
                        />
                    )}
                    {modal.type === 'rename' && (
                        <RenameForm
                            title="RENAME DATASET"
                            initialName={modal.item.name}
                            onRename={async (name) => {
                                await list.update(modal.item.id, { name });
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'share' && (
                        <ShareWithGroup kind="datasets" objectId={modal.item.id} objectName={modal.item.name} />
                    )}
                </Modal>
            )}
        </>
    );
};

export default DatasetsDashboard;
