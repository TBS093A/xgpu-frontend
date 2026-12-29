// Forms of the Serving view: a new endpoint, a new revision, the traffic split, a test request.
import React, { useState } from 'react';
import {
    MAX_PAGE_LIMIT,
    SERVING_DEVICES,
    SERVING_DEVICE_MAPS,
    SERVING_INTERCONNECTS,
    SERVING_KV_CACHE_QUANTS,
    SERVING_QUANTIZATIONS,
    SERVING_RUNTIMES,
    SERVING_SHARDING_STRATEGIES,
    SERVING_TASKS,
    aiModels,
    endpoints,
} from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { rules, validator } from '../../../../utils/validation';
import { Field } from '../../../forms/Field';
import { Form, useForm } from '../../../forms/Form';
import { Badge, Message, errorText } from '../../../ui';
import { optionsOf } from '../../common';
export { TryItPanel as InvokeForm } from './TryItPanel';

/** AI models the user may serve, as select options. */
function useModelOptions() {
    const models = useAsync(() => aiModels.list({ page: 1, limit: MAX_PAGE_LIMIT }), []);
    const items = models.data?.items || [];
    return [{ value: '', label: models.loading ? 'Loading models…' : 'Choose a model' }].concat(
        items.map((model) => ({ value: String(model.id), label: `${model.name} (#${model.id})` })),
    );
}

/** Python versions for native nodes; '' keeps the backend's default (the first). */
function usePythonOptions() {
    const versions = useAsync(() => endpoints.pythonVersions(), []);
    const offered = versions.data || [];
    const fallback = offered.length ? `Default (${offered[0]})` : 'Default';
    return [{ value: '', label: fallback }].concat(offered.map((version) => ({ value: version, label: `Python ${version}` })));
}

function parseShardWeights(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || trimmed.toLowerCase() === 'auto') return 'auto';
    const parts = trimmed.split(',').map((s) => Number(s.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n <= 0)) return null;
    return parts;
}

const validateEndpoint = validator({
    name: [rules.required],
    ai_model_id: [rules.required],
    nodes: [
        rules.required,
        rules.integer,
        rules.min(1),
        (value, values) => (values.sharding_strategy !== 'none' && Number(value) < 2 ? 'Distributed sharding requires at least 2 hosts' : null),
    ],
    shard_weights: [
        (value, values) => {
            if (values.sharding_strategy !== 'pipeline') return null;
            const parsed = parseShardWeights(value);
            if (parsed === null) return 'Use "auto" or comma-separated positive numbers (e.g. 65, 35)';
            if (Array.isArray(parsed) && parsed.length !== Number(values.nodes)) return `Provide exactly ${values.nodes} weights`;
            return null;
        },
    ],
    min_replicas: [rules.required, rules.integer, rules.min(0)],
    max_replicas: [rules.required, rules.integer, rules.min(1), (value, values) => (Number(value) < Number(values.min_replicas) ? 'At least the minimum' : null)],
    target_backlog: [rules.required, rules.integer, rules.min(1)],
    idle_seconds: [rules.required, rules.integer, rules.min(30)],
});

export function EndpointForm({ onCreated }) {
    const modelOptions = useModelOptions();
    const pythonOptions = usePythonOptions();
    const form = useForm(
        {
            name: '',
            ai_model_id: '',
            task: SERVING_TASKS[0],
            runtime: SERVING_RUNTIMES[0],
            device: SERVING_DEVICES[0],
            quantization: SERVING_QUANTIZATIONS[0],
            device_map: SERVING_DEVICE_MAPS[0],
            compile_model: false,
            parallel_slots: '4',
            context_length: '4096',
            kv_cache_quant: SERVING_KV_CACHE_QUANTS[0],
            gguf_file: '',
            draft_ai_model_id: '',
            draft_max: '8',
            sharding_strategy: 'none',
            nodes: '1',
            shard_weights: 'auto',
            interconnect: SERVING_INTERCONNECTS[0],
            allow_heterogeneous: 'true',
            min_gpu_memory_mb: '',
            python: '',
            min_replicas: '0',
            max_replicas: '1',
            target_backlog: '8',
            idle_seconds: '600',
        },
        validateEndpoint,
    );
    const { values } = form;
    const [optPlan, setOptPlan] = useState(null);
    const [optBusy, setOptBusy] = useState(false);
    const [optError, setOptError] = useState(null);

    const runAutoOptimize = async () => {
        if (!values.ai_model_id || optBusy) return;
        setOptBusy(true);
        setOptError(null);
        try {
            const plan = await endpoints.optimizePlan({
                ai_model_id: Number(values.ai_model_id),
                target_context_length: Number(values.context_length || 4096),
                prefer_throughput: true,
            });
            setOptPlan(plan);
            const rec = plan?.recommended_params || {};
            if (rec.task) form.set('task', rec.task);
            if (rec.runtime) form.set('runtime', rec.runtime);
            if (rec.device) form.set('device', rec.device);
            if (rec.quantization) form.set('quantization', rec.quantization);
            if (rec.kv_cache_quant) form.set('kv_cache_quant', rec.kv_cache_quant);
            if (rec.parallel_slots != null) form.set('parallel_slots', String(rec.parallel_slots));
            if (rec.context_length != null) form.set('context_length', String(rec.context_length));
            if (rec.sharding_strategy) form.set('sharding_strategy', rec.sharding_strategy);
            if (rec.nodes != null) form.set('nodes', String(rec.nodes));
            if (rec.interconnect) form.set('interconnect', rec.interconnect);
            if (Array.isArray(rec.shard_weights)) {
                form.set('shard_weights', rec.shard_weights.map((w) => Math.round(w * 100)).join(', '));
            } else {
                form.set('shard_weights', 'auto');
            }
            if (rec.draft_model_id != null) {
                form.set('draft_ai_model_id', String(rec.draft_model_id));
            }
        } catch (err) {
            setOptError(errorText(err));
        } finally {
            setOptBusy(false);
        }
    };

    const create = async () =>
        onCreated(
            await endpoints.create({
                name: values.name.trim(),
                params: {
                    ai_model_id: Number(values.ai_model_id),
                    task: values.task,
                    runtime: values.runtime,
                    device: values.device,
                    ...(values.runtime === 'simple-transformers'
                        ? {
                              quantization: values.quantization,
                              device_map: values.device_map,
                              compile_model: Boolean(values.compile_model),
                          }
                        : {}),
                    ...(values.runtime === 'llama-cpp'
                        ? {
                              parallel_slots: Number(values.parallel_slots),
                              context_length: Number(values.context_length),
                              kv_cache_quant: values.kv_cache_quant,
                              ...(values.gguf_file.trim() ? { gguf_file: values.gguf_file.trim() } : {}),
                              ...(values.draft_ai_model_id
                                  ? {
                                        draft_ai_model_id: Number(values.draft_ai_model_id),
                                        draft_max: Number(values.draft_max || 8),
                                    }
                                  : {}),
                          }
                        : {}),
                    ...(values.sharding_strategy !== 'none'
                        ? {
                              sharding_strategy: values.sharding_strategy,
                              nodes: Number(values.nodes),
                              interconnect: values.interconnect,
                              allow_heterogeneous: values.allow_heterogeneous === 'true',
                              ...(values.sharding_strategy === 'pipeline'
                                  ? {
                                        pipeline_parallel_size: Number(values.nodes),
                                        shard_weights: parseShardWeights(values.shard_weights) || 'auto',
                                    }
                                  : {}),
                              ...(values.sharding_strategy === 'tensor'
                                  ? { tensor_parallel_size: Number(values.nodes) }
                                  : {}),
                          }
                        : {}),
                    ...(values.device === 'CUDA' && values.min_gpu_memory_mb
                        ? { min_gpu_memory_mb: Number(values.min_gpu_memory_mb) }
                        : {}),
                    ...(values.python ? { python: values.python } : {}),
                },
                min_replicas: Number(values.min_replicas),
                max_replicas: Number(values.max_replicas),
                target_backlog: Number(values.target_backlog),
                idle_seconds: Number(values.idle_seconds),
            }),
        );
    return (
        <Form title="NEW ENDPOINT" onSubmit={create} submitLabel="CREATE ENDPOINT" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" placeholder="captions-prod" />
            <Field {...form.field('ai_model_id')} label="MODEL" type="select" options={modelOptions} />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: '0.25rem 0 0.75rem', flexWrap: 'wrap' }}>
                <button
                    type="button"
                    className="xg-btn xg-btn--secondary xg-btn--sm"
                    disabled={!values.ai_model_id || optBusy}
                    onClick={runAutoOptimize}
                    data-testid="auto-optimize-btn"
                >
                    <i className="fas fa-wand-magic-sparkles" aria-hidden="true" />{' '}
                    {optBusy ? 'Profiling GPUs…' : 'Auto-Optimize for my GPUs'}
                </button>
                <small className="xg-help" style={{ margin: 0 }}>
                    Inspects VRAM, model weights (GGUF/safetensors), sharding &amp; draft models and fills optimal params.
                </small>
            </div>
            {optError && <Message>{optError}</Message>}
            {optPlan && (
                <div
                    data-testid="auto-optimize-plan"
                    style={{
                        marginBottom: '0.85rem',
                        padding: '0.75rem 0.9rem',
                        borderRadius: 8,
                        background: 'rgba(56,189,248,0.06)',
                        border: '1px solid rgba(56,189,248,0.25)',
                        fontSize: '0.84rem',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: 6 }}>
                        <strong>GPU Profiler Plan</strong>
                        <Badge tone={optPlan.fit_status === 'single_gpu' ? 'success' : optPlan.fit_status === 'multi_host_sharded' ? 'info' : 'warning'}>
                            {optPlan.fit_status}
                        </Badge>
                        {optPlan.vram_estimate && (
                            <Badge tone="neutral">
                                Est. VRAM: {optPlan.vram_estimate.total_mb} MB (weights {optPlan.vram_estimate.weights_mb} + KV {optPlan.vram_estimate.kv_cache_mb})
                            </Badge>
                        )}
                        {optPlan.estimated_speedup?.label && <Badge tone="info">{optPlan.estimated_speedup.label}</Badge>}
                    </div>
                    {optPlan.placement_nodes?.length > 0 && (
                        <div style={{ marginBottom: 6 }}>
                            {optPlan.placement_nodes.map((n) => (
                                <div key={n.server_id} style={{ opacity: 0.9 }}>
                                    • <strong>{n.server_name}</strong> ({n.gpu_name}, {n.vram_mb} MB VRAM) →{' '}
                                    <strong>{n.share_pct}%</strong> (~{n.estimated_vram_mb} MB)
                                </div>
                            ))}
                        </div>
                    )}
                    {(optPlan.recommendations || []).map((tip, i) => (
                        <div key={i} style={{ opacity: 0.85 }}>
                            ✓ {tip}
                        </div>
                    ))}
                    {(optPlan.warnings || []).map((warn, i) => (
                        <div key={i} style={{ color: '#f59e0b' }}>
                            ⚠ {warn}
                        </div>
                    ))}
                </div>
            )}
            <div className="form-row">
                <Field {...form.field('task')} label="TASK" type="select" options={optionsOf(SERVING_TASKS)} />
                <Field {...form.field('runtime')} label="RUNTIME" type="select" options={optionsOf(SERVING_RUNTIMES)} />
                <Field {...form.field('device')} label="DEVICE" type="select" options={optionsOf(SERVING_DEVICES)} />
            </div>
            <div className="form-row">
                <Field
                    {...form.field('sharding_strategy')}
                    onChange={(next) => {
                        form.set('sharding_strategy', next);
                        if (next !== 'none' && Number(values.nodes) < 2) form.set('nodes', '2');
                        if (next === 'none') form.set('nodes', '1');
                    }}
                    label="MULTI-HOST SHARDING"
                    type="select"
                    options={SERVING_SHARDING_STRATEGIES}
                    help="Split one replica across multiple hosts on the same site (Pipeline = by layers; Tensor = within layers)"
                />
                {values.sharding_strategy !== 'none' && (
                    <Field
                        {...form.field('nodes')}
                        label="HOSTS PER REPLICA"
                        type="number"
                        min={2}
                        max={16}
                        help="Cooperating hosts forming one replica gang"
                    />
                )}
            </div>
            {values.sharding_strategy === 'pipeline' && (
                <Field
                    {...form.field('shard_weights')}
                    label="HOST CAPACITY SPLIT"
                    placeholder="auto (or e.g. 65, 35)"
                    help="auto assigns layer percentages from each host's free GPU VRAM; or specify custom shares per host"
                />
            )}
            {values.sharding_strategy !== 'none' && (
                <div className="form-row">
                    <Field
                        {...form.field('interconnect')}
                        label="INTERCONNECT"
                        type="select"
                        options={optionsOf(SERVING_INTERCONNECTS)}
                        help="auto uses TCP for Pipeline Parallelism (Windows/LAN) and NCCL for Tensor Parallelism"
                    />
                    <Field
                        {...form.field('allow_heterogeneous')}
                        label="HETEROGENEOUS GPUS"
                        type="select"
                        options={[
                            { value: 'true', label: 'Allowed (recommended for pipeline)' },
                            { value: 'false', label: 'Strict homogeneous only' },
                        ]}
                    />
                </div>
            )}
            {values.runtime === 'simple-transformers' && (
                <>
                    <div className="form-row">
                        <Field
                            {...form.field('quantization')}
                            label="QUANTIZATION"
                            type="select"
                            options={optionsOf(SERVING_QUANTIZATIONS)}
                            help="auto enables 4-bit NF4 when weights exceed GPU VRAM budget"
                        />
                        <Field
                            {...form.field('device_map')}
                            label="DEVICE MAP"
                            type="select"
                            options={optionsOf(SERVING_DEVICE_MAPS)}
                            help="auto enables multi-GPU or CPU RAM offload via accelerate"
                        />
                    </div>
                    <Field
                        {...form.field('compile_model')}
                        type="checkbox"
                        label="Enable Static KV Cache + torch.compile (faster decode after warmup)"
                    />
                    <Field
                        {...form.field('python')}
                        label="PYTHON"
                        type="select"
                        options={pythonOptions}
                        help="Nodes without Docker build this Python with torch for the replica; Docker nodes use the inference image"
                    />
                </>
            )}
            {values.runtime === 'llama-cpp' && (
                <>
                    <div className="form-row">
                        <Field
                            {...form.field('parallel_slots')}
                            label="PARALLEL SLOTS (-np)"
                            type="number"
                            min={1}
                            max={32}
                            help="Concurrent continuous-batching slots (4–8 ideal for 6–12 GB GPUs)"
                        />
                        <Field
                            {...form.field('context_length')}
                            label="CONTEXT / SLOT (-c)"
                            type="number"
                            min={512}
                            max={131072}
                            help="Context window per slot in tokens"
                        />
                        <Field
                            {...form.field('kv_cache_quant')}
                            label="KV CACHE QUANT"
                            type="select"
                            options={optionsOf(SERVING_KV_CACHE_QUANTS)}
                            help="q8_0 cuts KV cache VRAM in half with FlashAttention"
                        />
                    </div>
                    <Field
                        {...form.field('gguf_file')}
                        label="GGUF WEIGHT FILE (OPTIONAL)"
                        placeholder="Auto-selects best Q4_K_M .gguf in the model folder"
                    />
                    <div className="form-row">
                        <Field
                            {...form.field('draft_ai_model_id')}
                            label="SPECULATIVE DRAFT MODEL (OPTIONAL)"
                            type="select"
                            options={[
                                { value: '', label: 'None (standard decoding)' },
                                ...modelOptions.slice(1),
                            ]}
                            help="Smaller GGUF model from the same family (e.g. 0.5B draft for 7B target) for 1.5–2× faster decoding (-md)"
                        />
                        {values.draft_ai_model_id && (
                            <Field
                                {...form.field('draft_max')}
                                label="DRAFT TOKENS (--spec-draft-n-max)"
                                type="number"
                                min={1}
                                max={32}
                                help="Candidate tokens drafted per step (8 is ideal)"
                            />
                        )}
                    </div>
                </>
            )}
            {values.device === 'CUDA' && (
                <Field
                    {...form.field('min_gpu_memory_mb')}
                    label="MIN GPU VRAM (MB)"
                    type="number"
                    min={0}
                    placeholder="0 (any GPU)"
                    help="Optional minimum VRAM to target a stronger GPU (e.g. 5000 for >= 6 GB cards)"
                />
            )}
            <div className="form-row">
                <Field {...form.field('min_replicas')} label="MIN REPLICAS" type="number" min={0} max={10} help="0: scales to zero when idle" />
                <Field {...form.field('max_replicas')} label="MAX REPLICAS" type="number" min={1} max={10} />
            </div>
            <div className="form-row">
                <Field {...form.field('target_backlog')} label="REQUESTS PER REPLICA" type="number" min={1} help="Open requests before scaling up" />
                <Field {...form.field('idle_seconds')} label="IDLE SECONDS" type="number" min={30} help="Scale down after this long idle" />
            </div>
        </Form>
    );
}

/** A new revision: the same params with another model or runtime; it gets no traffic until ready. */
export function RevisionForm({ endpoint, onAdded }) {
    const modelOptions = useModelOptions();
    const form = useForm(
        { ai_model_id: String(endpoint.params?.ai_model_id ?? ''), runtime: endpoint.params?.runtime || SERVING_RUNTIMES[0] },
        validator({ ai_model_id: [rules.required] }),
    );
    const add = async () => {
        const revision = await endpoints.addRevision(endpoint.id, {
            ...endpoint.params,
            ai_model_id: Number(form.values.ai_model_id),
            runtime: form.values.runtime,
        });
        onAdded(revision);
        return `Revision ${revision.revision_number} added: mark it ready, then give it traffic.`;
    };
    return (
        <Form onSubmit={add} submitLabel="ADD REVISION" disabled={!form.isValid} className="inline-form">
            <div className="form-row">
                <Field {...form.field('ai_model_id')} label="MODEL" type="select" options={modelOptions} />
                <Field {...form.field('runtime')} label="RUNTIME" type="select" options={optionsOf(SERVING_RUNTIMES)} />
            </div>
        </Form>
    );
}

/** Weights of the revisions (0..100), summing to 100. */
export function TrafficForm({ endpoint, revisions, onSaved }) {
    const form = useForm(
        Object.fromEntries(revisions.map((revision) => [revision.id, String(revision.traffic_weight)])),
        (values) => {
            const sum = Object.values(values).reduce((acc, value) => acc + Number(value || 0), 0);
            return sum === 100 ? {} : { [revisions[0].id]: `The weights add up to ${sum}, not 100` };
        },
    );
    const save = async () => {
        const weights = Object.fromEntries(Object.entries(form.values).map(([id, value]) => [id, Number(value)]));
        onSaved(await endpoints.setTraffic(endpoint.id, weights));
        return 'Traffic split saved';
    };
    return (
        <Form onSubmit={save} submitLabel="SAVE TRAFFIC" disabled={!form.isValid} className="inline-form">
            <div className="form-row">
                {revisions.map((revision) => (
                    <Field
                        key={revision.id}
                        {...form.field(revision.id)}
                        error={form.errors[revision.id]}
                        label={`REVISION ${revision.revision_number} %`}
                        type="number"
                        min={0}
                        max={100}
                    />
                ))}
            </div>
        </Form>
    );
}
