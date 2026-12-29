import React, { useEffect, useState } from 'react';
import { Message, errorText } from './ui';

const FILES_PER_PAGE = 20;
const IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;
const VIDEO_RE = /\.(mp4|webm|mov)$/i;

/**
 * A paged list of stored files with download links and inline media previews (job outputs, dataset files).
 * `load({ page, limit })` resolves to Page<{ name, url }>; a 404 counts as "no files".
 * `reloadKey` reloads the list when it changes (e.g. after an upload).
 */
export function FileListing({ load, title = 'Files', emptyText = null, reloadKey }) {
    const [page, setPage] = useState(1);
    const [files, setFiles] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        load({ page, limit: FILES_PER_PAGE }).then(setFiles, (err) =>
            err?.response?.status === 404 ? setFiles({ total_count: 0, items: [] }) : setError(err),
        );
    }, [load, page, reloadKey]);

    if (error) return <Message>{errorText(error)}</Message>;
    if (!files) return null;
    if (files.total_count === 0) return emptyText && <p>{emptyText}</p>;
    const pages = Math.ceil(files.total_count / FILES_PER_PAGE);
    const images = files.items.filter((file) => IMAGE_RE.test(file.name));
    const videos = files.items.filter((file) => VIDEO_RE.test(file.name));
    const otherFiles = files.items.filter((file) => !IMAGE_RE.test(file.name) && !VIDEO_RE.test(file.name));
    return (
        <>
            <h3>
                {title} ({files.total_count})
            </h3>
            {videos.length > 0 && (
                <div className="render-videos">
                    {videos.map((video) => (
                        <div key={video.name} className="render-video">
                            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                            <video src={video.url} controls preload="metadata" />
                            <a className="link-button" href={video.url} target="_blank" rel="noreferrer">
                                {video.name}
                            </a>
                        </div>
                    ))}
                </div>
            )}
            {images.length > 0 && (
                <div className="render-gallery">
                    {images.map((img) => (
                        <a key={img.name} href={img.url} target="_blank" rel="noreferrer" className="render-frame">
                            <img src={img.url} alt={img.name} loading="lazy" />
                            <span>{img.name}</span>
                        </a>
                    ))}
                </div>
            )}
            {otherFiles.length > 0 && (
                <ul className="output-files">
                    {otherFiles.map((file) => (
                        <li key={file.name}>
                            <a className="link-button" href={file.url} target="_blank" rel="noreferrer">
                                {file.name}
                            </a>
                        </li>
                    ))}
                </ul>
            )}
            {pages > 1 && (
                <div className="action-buttons">
                    <button className="link-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                        Previous
                    </button>
                    <span>
                        {page} / {pages}
                    </span>
                    <button className="link-button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                        Next
                    </button>
                </div>
            )}
        </>
    );
}
