import client, { data } from './client';
import { createResource } from './resource';
import { postFiles } from './storage';

const resource = createResource('/ai/models');

export const aiModels = {
    ...resource,

    /**
     * Upload files under the model's prefix with the presigned POST policy from its detail
     * (`upload` is present only for users allowed to edit the model).
     */
    uploadFiles(model, files, onProgress) {
        if (!model.upload) throw new Error('You cannot upload files to this model');
        return postFiles(model.upload, model.path, files, onProgress);
    },

    /** Create the model and upload its first files. */
    async createWithFiles({ name, is_public, architecture, task, files }, onProgress) {
        const model = await resource.create({
            name,
            is_public,
            ...(architecture ? { architecture } : {}),
            ...(task ? { task } : {}),
        });
        if (files.length) await aiModels.uploadFiles(model, files, onProgress);
        return model;
    },

    /** Canonical AI model architecture families & task categories with live counts. */
    taxonomy: (params = {}) => client.get('/ai/models/taxonomy', { params }).then(data),

    /** Search models live on Hugging Face Hub (optional X-HF-Token header for private repos). */
    searchHuggingFace: ({ q = '', task = '', limit = 12, hfToken = '' } = {}) =>
        client
            .get('/ai/models/huggingface/search', {
                params: { q, ...(task ? { task } : {}), limit },
                ...(hfToken ? { headers: { 'X-HF-Token': hfToken } } : {}),
            })
            .then(data),

    /** Pull a Hugging Face Hub repository directly into object storage as a new AI model. */
    pullHuggingFace: (payload) => client.post('/ai/models/pull-huggingface', payload).then(data),

    /** Poll the progress of one Hugging Face pull by UUID. */
    getPull: (pullId) => client.get(`/ai/models/pulls/${encodeURIComponent(pullId)}`).then(data),

    /** List recent Hugging Face pulls for an AI model. */
    listPulls: (modelId) => client.get(`${resource.itemPath(modelId)}/pulls`).then(data),
};
