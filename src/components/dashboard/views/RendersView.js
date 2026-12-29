import React from 'react';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatBytes, shortId } from '../../../utils/format';
import { ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { DetailRows, Modal } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { StorageSummaryBar } from '../StorageSummaryBar';
import { RenameForm, deleteAction, useActionRunner, useModal } from '../common';
import { JobForm } from './jobs/JobForm';

const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;
const VIDEO = /\.(mp4|webm|mov)$/i;
const fileName = (key) => key.split('/').pop();

/** Files of a render: videos (video-encode output in video/) and everything else as frames. */
const splitFiles = (files) => ({
    videos: files.filter((file) => VIDEO.test(file.key)),
    frames: files.filter((file) => !VIDEO.test(file.key)),
});

function Videos({ videos }) {
    if (!videos.length) return null;
    return (
        <>
            <h3>Video</h3>
            {videos.map((video) => (
                <div key={video.key} className="render-video">
                    {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                    <video src={video.url} controls preload="metadata" />
                    <a href={video.url} target="_blank" rel="noopener noreferrer">
                        <i className="fas fa-download" /> {fileName(video.key)}
                    </a>
                </div>
            ))}
        </>
    );
}

/** Frames of a render (presigned URLs from GET /3d/renders/{id}). */
function FrameGallery({ files }) {
    if (!files.length) return <p>No frames stored for this render.</p>;
    return (
        <div className="render-gallery">
            {files.map((file) => (
                <a key={file.key} href={file.url} target="_blank" rel="noopener noreferrer" className="render-frame">
                    {IMAGE.test(file.key) ? (
                        <img src={file.url} alt={fileName(file.key)} loading="lazy" />
                    ) : (
                        <i className="fas fa-file-image fa-3x" />
                    )}
                    <span>{fileName(file.key)}</span>
                </a>
            ))}
        </div>
    );
}

const columns = [
    { label: 'Name', value: (render) => render.name },
    { label: 'Size', value: (render) => (render.size_bytes != null ? formatBytes(render.size_bytes) : '-') },
    { label: 'Job', value: (render) => (render.job_id ? shortId(render.job_id) : '-') },
    { label: '3D model', value: (render) => (render.model_id != null ? `#${render.model_id}` : '-') },
];

const RendersDashboard = () => {
    const [selectedId, select] = useSelection();
    const { open: openView } = useDashboard();
    const list = useResource(resources.renders, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const actions = () => [
        { label: 'Encode video', onClick: (render) => open('encode', render) },
        { label: 'Rename', onClick: (render) => open('rename', render) },
        { label: 'Share', onClick: (render) => open('share', render) },
        {
            label: 'Delete',
            className: 'delete-button',
            onClick: run(deleteAction(list, { label: 'Render', selectedId, select })),
        },
    ];

    const renderDetails = (render) => {
        const { videos, frames } = splitFiles(render.files || []);
        return (
        <>
            <h3>Render Details</h3>
            <DetailRows
                rows={[
                    ['ID', render.id],
                    ['Name', render.name],
                    ['Size', render.size_bytes != null ? formatBytes(render.size_bytes) : '-'],
                    ['Storage prefix', render.path],
                    ['Frames', render.files ? frames.length : '...'],
                ]}
            />
            <div className="action-buttons details-actions">
                {render.job_id && (
                    <button className="update-button" onClick={() => openView('jobs', render.job_id)}>
                        <i className="fas fa-tasks" /> Job {shortId(render.job_id)}
                    </button>
                )}
                {render.model_id != null && (
                    <button className="update-button" onClick={() => openView('3d-models', render.model_id)}>
                        <i className="fas fa-cube" /> 3D model #{render.model_id}
                    </button>
                )}
            </div>
            {render.files ? (
                <>
                    <Videos videos={videos} />
                    <h3>Frames</h3>
                    <FrameGallery files={frames} />
                </>
            ) : (
                <p>Loading files...</p>
            )}
        </>
        );
    };

    return (
        <>
            <StorageSummaryBar section="renders_3d" reloadKey={list.items.length} />
            <ResourceList
                title="Renders"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={renderDetails}
                emptyText="No renders yet. They appear when a blender-render job succeeds."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'rename' && (
                        <RenameForm
                            title="RENAME RENDER"
                            initialName={modal.item.name}
                            onRename={async (name) => {
                                await list.update(modal.item.id, { name });
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'share' && <ShareWithGroup kind="renders" objectId={modal.item.id} objectName={modal.item.name} />}
                    {modal.type === 'encode' && (
                        <JobForm
                            initial={{ workload: 'video-encode', params: { render_id: modal.item.id } }}
                            onSubmitted={(job) => {
                                close();
                                openView('jobs', job.id);
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default RendersDashboard;
