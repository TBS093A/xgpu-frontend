// Experiment tracking (runs, metrics, reproducible clones) and the model registry (families,
// versions, promotions, lineage): /experiments/v1 and /models/v1 of the backend.
// The backend has no list endpoints for experiments or families yet: the views keep the ones the
// user created or opened (utils/recent.js) and load everything else by id.
import client, { data } from './client';

export const MODEL_STAGES = ['STAGING', 'PRODUCTION', 'ARCHIVED'];
export const MODEL_FRAMEWORKS = ['pytorch', 'llama-cpp', 'transformers', 'diffusers', 'onnx', 'tensorflow', 'jax', 'other'];

const enc = encodeURIComponent;
const experimentPath = (id) => `/experiments/v1/experiments/${enc(id)}`;
const runPath = (id) => `/experiments/v1/runs/${enc(id)}`;

export const experiments = {
    /** { experiments: [{ id, project_id, name, description, tags, run_count, latest_run_at, created_at }] } */
    list: (params = {}) => client.get('/experiments/v1/experiments', { params }).then(data),
    /** body: { project_id, name, description?, tags[] } */
    create: (body) => client.post('/experiments/v1/experiments', body).then(data),
    remove: (id) => client.delete(experimentPath(id)).then(data),
    /** { experiment_id, runs[] }; filters: tag, dataset_version_id, base_model_version_id, param_key, param_value */
    compare: (id, filters = {}) => client.get(`${experimentPath(id)}/compare`, { params: filters }).then(data),
    /** { experiment_id, metric, available_metrics[], runs[{ run_id, run_name, status, points[] }] } */
    series: (id, params = {}) => client.get(`${experimentPath(id)}/series`, { params }).then(data),
    /** body: { name, job_id?, tags[], notes?, params{} } */
    addRun: (id, body) => client.post(`${experimentPath(id)}/runs`, body).then(data),
    removeRun: (runId) => client.delete(runPath(runId)).then(data),

    /** { name, total_points, returned_points, downsampled, points: [{ step, value }] } */
    metric: (runId, name, { maxPoints = 500 } = {}) =>
        client.get(`${runPath(runId)}/metrics/${enc(name)}`, { params: { max_points: maxPoints } }).then(data),
    logMetrics: (runId, points) => client.post(`${runPath(runId)}/metrics`, { points }).then(data),
    manifest: (runId) => client.get(`${runPath(runId)}/manifest`).then(data),
    /** { cloned_from_run_id, run_id, clone_spec } */
    clone: (runId) => client.post(`${runPath(runId)}/clone`).then(data),

    /** Eval Arena (LLM-as-a-Judge + deterministic rubrics). */
    arenaRubrics: () => client.get('/experiments/v1/arena/rubrics').then(data),
    runArena: (body) => client.post('/experiments/v1/arena/run', body).then(data),
};

export const modelRegistry = {
    /** { families: [{ id, project_id, name, framework, license, model_card, version_count, versions[] }] } */
    listFamilies: (params = {}) => client.get('/models/v1/families', { params }).then(data),
    /** body: { project_id, name, framework, license?, model_card?, require_eval_gate?, eval_gate_rules? } */
    createFamily: (body) => client.post('/models/v1/families', body).then(data),
    /** body: { license?, model_card?, require_eval_gate?, eval_gate_rules? } */
    updateFamily: (familyId, body) => client.patch(`/models/v1/families/${enc(familyId)}`, body).then(data),
    removeFamily: (familyId) => client.delete(`/models/v1/families/${enc(familyId)}`).then(data),
    /** body: { artifact_uri, artifact_digest, source_run_id?, base_version_id?, aliases[] }; starts in STAGING */
    registerVersion: (familyId, body) => client.post(`/models/v1/families/${enc(familyId)}/versions`, body).then(data),
    /** body: { stage, alias?, note? } */
    promote: (versionId, body) => client.post(`/models/v1/versions/${enc(versionId)}/promote`, body).then(data),
    /** body: { endpoint_name?, target_endpoint_id?, ai_model_id?, task, runtime, device, ... } */
    deployVersion: (versionId, body) => client.post(`/models/v1/versions/${enc(versionId)}/deploy`, body).then(data),
    /** { model_version, source_run, base_model_version } */
    lineage: (versionId) => client.get(`/models/v1/versions/${enc(versionId)}/lineage`).then(data),
};
