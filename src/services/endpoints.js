// Serving: inference endpoints (replica jobs scaled by their queue), their revisions and traffic.
import client, { API_PREFIX, data } from './client';
import { createResource } from './resource';
import { session } from './session';

// InferenceServerParams of the backend (workloads/inference_server.py, endpoints/runtimes.py).
export const SERVING_TASKS = ['text-generation', 'embeddings', 'caption', 'ocr', 'classification'];
export const SERVING_RUNTIMES = ['simple-transformers', 'llama-cpp', 'vllm', 'sglang', 'tgi', 'triton'];
export const SERVING_DEVICES = ['CUDA', 'CPU'];
export const SERVING_QUANTIZATIONS = ['auto', 'none', '4bit', '8bit'];
export const SERVING_KV_CACHE_QUANTS = ['q8_0', 'f16', 'q4_0'];
export const SERVING_DEVICE_MAPS = ['auto', 'single'];
export const SERVING_SHARDING_STRATEGIES = [
    { value: 'none', label: 'Single host (no sharding)' },
    { value: 'pipeline', label: 'Pipeline Parallelism (by layers — heterogeneous GPUs)' },
    { value: 'tensor', label: 'Tensor Parallelism (within layers — homogeneous)' },
    { value: 'hybrid', label: 'Hybrid (TP × PP)' },
];
export const SERVING_INTERCONNECTS = ['auto', 'tcp', 'nccl'];

/** An example request body per task, for the invoke form. */
export const EXAMPLE_INPUTS = {
    'text-generation': { prompt: 'Write a haiku about GPUs.', max_new_tokens: 1024, temperature: 0.7 },
    embeddings: { text: 'Distributed GPU inference with low latency' },
    caption: { image_base64: '' },
    ocr: { image_base64: '' },
    classification: { image_base64: '', top_k: 5 },
};

/**
 * Python versions a native node (no Docker) may build for a replica: the backend's
 * XGPU_PYTHON_VERSIONS (first = default), offered as the `python` enum of the AI workloads.
 */
export const pythonVersionsOf = (workloads) =>
    (workloads || []).map((workload) => workload.params_schema?.properties?.python?.enum).find(Boolean) || [];

const resource = createResource('/endpoints');
const revisionsPath = (id) => `${resource.itemPath(id)}/revisions`;

/**
 * Stream OpenAI-compatible SSE tokens from POST /api/v1/chat/completions (`stream: true`).
 * Calls `onChunk(deltaText)` as tokens arrive and resolves with full text & timing metrics.
 */
async function streamChatCompletions(model, body, { onChunk, onMeta, signal } = {}) {
    const token = session.getToken();
    const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const startedAt = performance.now();
    const response = await fetch(`${API_PREFIX}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ wait_seconds: 300, ...body, model, stream: true }),
        signal,
    });
    if (!response.ok) {
        let detail = `Request failed (${response.status})`;
        try {
            const parsed = await response.json();
            if (typeof parsed?.detail === 'string') detail = parsed.detail;
        } catch {
            // keep status fallback
        }
        throw new Error(detail);
    }

    const revisionId = response.headers.get('X-XGPU-Revision-Id') || null;
    if (onMeta && revisionId) onMeta({ revision_id: revisionId });

    const reader = response.body?.getReader();
    if (!reader) throw new Error('Streaming response body is unavailable in this browser');
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let requestId = null;
    let finishReason = null;
    let chunks = 0;
    let ttftMs = null;
    let usage = null;
    let timings = null;

    const processLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        let evt;
        try {
            evt = JSON.parse(payload);
        } catch {
            return;
        }
        if (evt.id) requestId = evt.id;
        if (evt.error) throw new Error(String(evt.error));
        if (evt.usage) usage = evt.usage;
        if (evt.timings) timings = evt.timings;
        const choice = evt.choices?.[0];
        const delta = choice?.delta?.content;
        if (delta) {
            if (ttftMs === null) ttftMs = Math.round(performance.now() - startedAt);
            chunks += 1;
            fullText += delta;
            if (onChunk) onChunk(delta, fullText);
        }
        if (choice?.finish_reason) finishReason = choice.finish_reason;
    };

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) processLine(line);
    }
    if (buffer.trim()) processLine(buffer);

    return {
        id: requestId,
        revision_id: revisionId,
        status: 'DONE',
        finish_reason: finishReason || 'stop',
        output: { text: fullText, ...(usage ? { usage } : {}), ...(timings ? { timings } : {}) },
        usage,
        timings,
        chunks,
        ttftMs: timings?.ttft_ms ?? ttftMs,
        elapsedMs: Math.round(performance.now() - startedAt),
    };
}

export const endpoints = {
    ...resource,

    pythonVersions: () => client.get('/workloads').then(data).then(pythonVersionsOf),
    revisions: (id) => client.get(revisionsPath(id)).then(data),
    addRevision: (id, params) => client.post(revisionsPath(id), { params }).then(data),
    markReady: (id, revisionId) => client.post(`${revisionsPath(id)}/${encodeURIComponent(revisionId)}/ready`).then(data),
    /** weights: { revision_id: 0..100 }, summing to 100 */
    setTraffic: (id, weights) => client.put(`${resource.itemPath(id)}/traffic`, { weights }).then(data),
    rollback: (id, targetRevisionId) =>
        client.post(`${resource.itemPath(id)}/rollback`, { target_revision_id: targetRevisionId }).then(data),

    /** One request; waits up to `wait_seconds` for the answer. */
    invoke: (id, input, waitSeconds = 180) =>
        client.post(`${resource.itemPath(id)}/invoke`, { input, wait_seconds: waitSeconds }).then(data),

    /** Launch an inference stress test / throughput benchmark wave against an endpoint. */
    benchmark: (id, body) => client.post(`${resource.itemPath(id)}/benchmark`, body).then(data),

    /** Auto-Optimizer & GPU Profiler: recommend runtime, quantization, sharding & draft model. */
    optimizePlan: (body) => client.post('/endpoints/optimize-plan', body).then(data),

    /** OpenAI-compatible non-streaming chat completion. */
    chatCompletions: (model, body) =>
        client.post('/v1/chat/completions', { wait_seconds: 300, ...body, model, stream: false }).then(data),

    /** OpenAI-compatible live SSE streaming chat completion. */
    streamChatCompletions,

    /** OpenAI-compatible model catalog (GET /v1/models). */
    openaiModels: () => client.get('/v1/models').then(data),

    /** Per-endpoint scoped API keys (xgpu_ep_...) for external OpenAI clients. */
    keys: {
        list: (endpointId) => client.get(`${resource.itemPath(endpointId)}/keys`).then(data),
        create: (endpointId, body) => client.post(`${resource.itemPath(endpointId)}/keys`, body).then(data),
        rotate: (endpointId, keyId) =>
            client.post(`${resource.itemPath(endpointId)}/keys/${encodeURIComponent(keyId)}/rotate`).then(data),
        revoke: (endpointId, keyId) =>
            client.delete(`${resource.itemPath(endpointId)}/keys/${encodeURIComponent(keyId)}`).then(data),
    },
};
