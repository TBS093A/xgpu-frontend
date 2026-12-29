import client, { data } from './client';
import { createResource } from './resource';
import { fileExtension, putFile } from './storage';

const resource = createResource('/3d/models');

const fileMeta = (file) => ({ extension: fileExtension(file.name), size: String(file.size) });

/** PUT the file to the new row's upload_url; drop the row again when the upload fails. */
async function uploadInto(model, file, onProgress) {
    try {
        await putFile(model.upload_url, file, onProgress);
    } catch (error) {
        await resource.remove(model.id).catch(() => {});
        throw error;
    }
    return model;
}

export const models3d = {
    ...resource, // update(id, { name }): PUT only renames

    /** New row with the next version (or `version`), answered with its own upload_url. */
    createVersion: (id, body = {}) => client.post(`${resource.itemPath(id)}/versions`, body).then(data),

    /** Register the model, then upload the file to its presigned PUT URL. */
    upload: async ({ name, file }, onProgress) =>
        uploadInto(await resource.create({ name, ...fileMeta(file) }), file, onProgress),

    uploadVersion: async (id, { file, version }, onProgress) =>
        uploadInto(await models3d.createVersion(id, { ...fileMeta(file), version: version || undefined }), file, onProgress),

    /** List rows carry no URLs; the detail does (presigned, short-lived). */
    downloadUrl: (id) => resource.get(id).then((model) => model.download_url),

    /** Trigger a fast Blender worker export of a .blend model to an interactive browser preview.glb. */
    generatePreview: (id) => client.post(`${resource.itemPath(id)}/preview`).then(data),
};
