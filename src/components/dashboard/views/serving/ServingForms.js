// Forms of the Serving view: a new endpoint, a new revision, the traffic split, a test request.
import React from 'react';
import {
    MAX_PAGE_LIMIT,
    SERVING_DEVICES,
    SERVING_DEVICE_MAPS,
    SERVING_QUANTIZATIONS,
    SERVING_RUNTIMES,
    SERVING_TASKS,
    aiModels,
    endpoints,
} from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { rules, validator } from '../../../../utils/validation';
import { Field } from '../../../forms/Field';
import { Form, useForm } from '../../../forms/Form';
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

const validateEndpoint = validator({
    name: [rules.required],
    ai_model_id: [rules.required],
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
                        ? { quantization: values.quantization, device_map: values.device_map }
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
            <div className="form-row">
                <Field {...form.field('task')} label="TASK" type="select" options={optionsOf(SERVING_TASKS)} />
                <Field {...form.field('runtime')} label="RUNTIME" type="select" options={optionsOf(SERVING_RUNTIMES)} />
                <Field {...form.field('device')} label="DEVICE" type="select" options={optionsOf(SERVING_DEVICES)} />
            </div>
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
                        {...form.field('python')}
                        label="PYTHON"
                        type="select"
                        options={pythonOptions}
                        help="Nodes without Docker build this Python with torch for the replica; Docker nodes use the inference image"
                    />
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
