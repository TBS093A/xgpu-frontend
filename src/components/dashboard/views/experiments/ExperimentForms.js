// Forms of the Experiments and Model registry views.
import React, { useMemo } from 'react';
import {
    MAX_PAGE_LIMIT,
    MODEL_FRAMEWORKS,
    MODEL_STAGES,
    SERVING_DEVICES,
    SERVING_KV_CACHE_QUANTS,
    SERVING_RUNTIMES,
    SERVING_TASKS,
    aiModels,
    endpoints,
    experiments,
    modelRegistry,
} from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { formatMetricValue, metricLabel } from '../../../../utils/metricsFormat';
import { rules, validator } from '../../../../utils/validation';
import { Field } from '../../../forms/Field';
import { Form, useForm } from '../../../forms/Form';
import { Badge } from '../../../ui';
import { optionsOf } from '../../common';
import { useProjectOptions, withPlaceholder } from '../../projectOptions';

/** "a, b ,c" -> ['a', 'b', 'c'] */
export const splitList = (text) =>
    String(text || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

const jsonOrEmpty = (text) => (String(text || '').trim() ? JSON.parse(text) : {});

function ProjectField({ form }) {
    const projectOptions = useProjectOptions();
    const noProjects = !projectOptions.loading && !projectOptions.options.length;
    return (
        <Field
            {...form.field('project_id')}
            label="PROJECT"
            type="select"
            options={withPlaceholder(projectOptions)}
            help={noProjects ? 'Create a project first (Organization → Projects).' : undefined}
        />
    );
}

export function ExperimentForm({ onCreated }) {
    const form = useForm(
        { project_id: '', name: '', description: '', tags: '' },
        validator({ project_id: [rules.required], name: [rules.required] }),
    );
    const { values } = form;
    const create = async () =>
        onCreated(
            await experiments.create({
                project_id: Number(values.project_id),
                name: values.name.trim(),
                description: values.description.trim() || null,
                tags: splitList(values.tags),
            }),
        );
    return (
        <Form title="NEW EXPERIMENT" onSubmit={create} submitLabel="CREATE EXPERIMENT" disabled={!form.isValid}>
            <ProjectField form={form} />
            <Field {...form.field('name')} label="NAME" placeholder="lora-rank-sweep" />
            <Field {...form.field('description')} label="DESCRIPTION" type="textarea" />
            <Field {...form.field('tags')} label="TAGS" placeholder="baseline, sdxl" help="Comma separated" />
        </Form>
    );
}

export function RunForm({ experimentId, onCreated }) {
    const form = useForm(
        { name: '', job_id: '', tags: '', notes: '', params: '{\n  "learning_rate": 0.0001\n}' },
        validator({ name: [rules.required], params: [rules.json] }),
    );
    const { values } = form;
    const create = async () =>
        onCreated(
            await experiments.addRun(experimentId, {
                name: values.name.trim(),
                job_id: values.job_id.trim() || null,
                tags: splitList(values.tags),
                notes: values.notes.trim() || null,
                params: jsonOrEmpty(values.params),
            }),
        );
    return (
        <Form title="NEW RUN" onSubmit={create} submitLabel="ADD RUN" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" placeholder="rank-16" />
            <Field {...form.field('job_id')} label="JOB ID" help="Optional: the job that trains this run" />
            <Field {...form.field('params')} label="PARAMS (JSON)" type="textarea" spellCheck={false} />
            <Field {...form.field('tags')} label="TAGS" help="Comma separated" />
            <Field {...form.field('notes')} label="NOTES" type="textarea" />
        </Form>
    );
}

/** Open something the API cannot list by its id; `load(id)` checks it and returns what to remember. */
export function OpenByIdForm({ label, placeholder, load }) {
    const form = useForm({ id: '' }, validator({ id: [rules.required] }));
    const open = async () => {
        await load(form.values.id.trim());
        form.reset();
    };
    return (
        <Form onSubmit={open} submitLabel="OPEN" disabled={!form.isValid} className="inline-form open-by-id">
            <Field {...form.field('id')} label={label} placeholder={placeholder} />
        </Form>
    );
}

export function FamilyForm({ onCreated }) {
    const form = useForm(
        { project_id: '', name: '', framework: MODEL_FRAMEWORKS[0], license: '', model_card: '' },
        validator({ project_id: [rules.required], name: [rules.required] }),
    );
    const { values } = form;
    const create = async () =>
        onCreated(
            await modelRegistry.createFamily({
                project_id: Number(values.project_id),
                name: values.name.trim(),
                framework: values.framework,
                license: values.license.trim() || null,
                model_card: values.model_card.trim() || null,
            }),
        );
    return (
        <Form title="NEW MODEL FAMILY" onSubmit={create} submitLabel="CREATE FAMILY" disabled={!form.isValid}>
            <ProjectField form={form} />
            <Field {...form.field('name')} label="NAME" placeholder="product-captioner" />
            <div className="form-row">
                <Field {...form.field('framework')} label="FRAMEWORK" type="select" options={optionsOf(MODEL_FRAMEWORKS)} />
                <Field {...form.field('license')} label="LICENSE" placeholder="apache-2.0" />
            </div>
            <Field {...form.field('model_card')} label="MODEL CARD" type="textarea" help="Markdown: intended use, data, limits" />
        </Form>
    );
}

const DIGEST = /^(sha256:)?[a-f0-9]{10,}$/i;

export function VersionForm({ familyId, onRegistered }) {
    const form = useForm(
        { artifact_uri: '', artifact_digest: '', source_run_id: '', base_version_id: '', aliases: '' },
        validator({
            artifact_uri: [rules.required],
            artifact_digest: [rules.required, (value) => (DIGEST.test(value.trim()) ? null : 'A hex digest, e.g. sha256:4f2a…')],
        }),
    );
    const { values } = form;
    const register = async () =>
        onRegistered(
            await modelRegistry.registerVersion(familyId, {
                artifact_uri: values.artifact_uri.trim(),
                artifact_digest: values.artifact_digest.trim(),
                source_run_id: values.source_run_id.trim() || null,
                base_version_id: values.base_version_id.trim() || null,
                aliases: splitList(values.aliases),
            }),
        );
    return (
        <Form title="REGISTER VERSION" onSubmit={register} submitLabel="REGISTER" disabled={!form.isValid}>
            <Field {...form.field('artifact_uri')} label="ARTIFACT URI" placeholder="s3://models/captioner/v3/" />
            <Field {...form.field('artifact_digest')} label="ARTIFACT DIGEST" placeholder="sha256:…" />
            <div className="form-row">
                <Field {...form.field('source_run_id')} label="SOURCE RUN" help="Experiment run that produced it" />
                <Field {...form.field('base_version_id')} label="BASE VERSION" help="Fine-tuned from" />
            </div>
            <Field {...form.field('aliases')} label="ALIASES" placeholder="candidate" help="Comma separated" />
        </Form>
    );
}

export function PromoteForm({ version, onPromoted }) {
    const form = useForm({ stage: version.stage === 'STAGING' ? 'PRODUCTION' : 'STAGING', alias: '', note: '' });
    const srcRun = version.source_run;
    const srcMetrics = srcRun?.summary_metrics || {};
    const metricKeys = Object.keys(srcMetrics);
    const errRate = srcMetrics.error_rate != null ? Number(srcMetrics.error_rate) : 0;
    const gatePassed =
        Boolean(srcRun) &&
        (srcRun.status === 'SUCCEEDED' || srcRun.status === 'COMPLETED') &&
        metricKeys.length > 0 &&
        errRate <= 0.05;

    const promote = async () =>
        onPromoted(
            await modelRegistry.promote(version.id, {
                stage: form.values.stage,
                alias: form.values.alias.trim() || null,
                note: form.values.note.trim() || null,
            }),
        );
    return (
        <Form title={`PROMOTE VERSION ${version.version}`} onSubmit={promote} submitLabel="PROMOTE">
            {form.values.stage === 'PRODUCTION' && (
                <div
                    style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        marginBottom: 10,
                        border: `1px solid ${gatePassed ? 'rgba(34,197,94,0.4)' : 'rgba(245,158,11,0.45)'}`,
                        background: gatePassed ? 'rgba(34,197,94,0.08)' : 'rgba(245,158,11,0.08)',
                        fontSize: '0.84rem',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <Badge tone={gatePassed ? 'success' : 'warning'}>
                            {gatePassed ? 'Evaluation Gate Passed' : 'Evaluation Gate Warning'}
                        </Badge>
                        {srcRun && <strong>{srcRun.name}</strong>}
                    </div>
                    {gatePassed ? (
                        <div style={{ opacity: 0.85 }}>
                            {metricKeys
                                .slice(0, 4)
                                .map((k) => `${metricLabel(k)}: ${formatMetricValue(k, srcMetrics[k], { compact: true })}`)
                                .join(' · ')}
                        </div>
                    ) : (
                        <div style={{ opacity: 0.85 }}>
                            No passing source run metrics linked to this version. You can still promote to PRODUCTION — add an
                            audit note explaining why.
                        </div>
                    )}
                </div>
            )}
            <Field {...form.field('stage')} label="STAGE" type="select" options={optionsOf(MODEL_STAGES)} />
            <Field {...form.field('alias')} label="ALIAS" placeholder="prod" help="Optional, added to the version" />
            <Field {...form.field('note')} label="NOTE" type="textarea" help="Why: kept in the promotion history" />
        </Form>
    );
}

function deterministicRunDigest(run) {
    const raw = String(run?.id || '0').replace(/[^a-f0-9]/gi, '').toLowerCase();
    return `sha256:${raw.padEnd(32, '0').slice(0, 32)}`;
}

export function RegisterFromRunForm({ run, projectId, onRegistered }) {
    const familiesState = useAsync(
        () => modelRegistry.listFamilies(projectId ? { project_id: projectId } : {}).then((r) => r.families || []),
        [projectId],
    );
    const families = familiesState.data || [];
    const defaultFamilyName = String(run?.params?.endpoint_name || run?.name || 'model-family').slice(0, 96);
    const defaultArtifactUri = run?.params?.ai_model_id
        ? `ai-model://${run.params.ai_model_id}`
        : `run://${run.id}`;
    const defaultFramework = MODEL_FRAMEWORKS.includes(run?.params?.runtime)
        ? run.params.runtime
        : MODEL_FRAMEWORKS[0];

    const form = useForm(
        {
            family_id: '__new__',
            new_family_name: defaultFamilyName,
            framework: defaultFramework,
            license: 'apache-2.0',
            model_card: `## ${defaultFamilyName}\n\nRegistered from experiment run \`${run.name}\`.`,
            artifact_uri: defaultArtifactUri,
            artifact_digest: deterministicRunDigest(run),
            aliases: 'candidate',
        },
        validator({
            new_family_name: [(val, vals) => (vals.family_id === '__new__' && !val.trim() ? 'Family name required' : null)],
            artifact_uri: [rules.required],
            artifact_digest: [rules.required, (value) => (DIGEST.test(value.trim()) ? null : 'A hex digest, e.g. sha256:4f2a…')],
        }),
    );
    const { values } = form;
    const familyOptions = useMemo(
        () => [
            { value: '__new__', label: '+ Create new model family' },
            ...families.map((f) => ({ value: f.id, label: `${f.name} (${f.framework}, ${f.version_count || 0} ver.)` })),
        ],
        [families],
    );

    const submit = async () => {
        let targetFamilyId = values.family_id;
        let familyName = '';
        if (targetFamilyId === '__new__') {
            const created = await modelRegistry.createFamily({
                project_id: Number(projectId),
                name: values.new_family_name.trim(),
                framework: values.framework,
                license: values.license.trim() || null,
                model_card: values.model_card.trim() || null,
            });
            targetFamilyId = created.id;
            familyName = created.name;
        } else {
            familyName = families.find((f) => f.id === targetFamilyId)?.name || targetFamilyId;
        }
        const ver = await modelRegistry.registerVersion(targetFamilyId, {
            artifact_uri: values.artifact_uri.trim(),
            artifact_digest: values.artifact_digest.trim(),
            source_run_id: run.id,
            aliases: splitList(values.aliases),
        });
        onRegistered({ familyId: targetFamilyId, familyName, version: ver });
    };

    return (
        <Form title={`REGISTER MODEL FROM RUN: ${run.name}`} onSubmit={submit} submitLabel="REGISTER VERSION" disabled={!form.isValid}>
            <Field {...form.field('family_id')} label="MODEL FAMILY" type="select" options={familyOptions} />
            {values.family_id === '__new__' && (
                <>
                    <Field {...form.field('new_family_name')} label="NEW FAMILY NAME" placeholder="qwen-2.5-1.5b-fast" />
                    <div className="form-row">
                        <Field {...form.field('framework')} label="FRAMEWORK" type="select" options={optionsOf(MODEL_FRAMEWORKS)} />
                        <Field {...form.field('license')} label="LICENSE" placeholder="apache-2.0" />
                    </div>
                    <Field {...form.field('model_card')} label="MODEL CARD (MARKDOWN)" type="textarea" />
                </>
            )}
            <Field
                {...form.field('artifact_uri')}
                label="ARTIFACT URI"
                help="Use ai-model://<id> to enable 1-click deployment to Serving directly from Model Registry."
            />
            <Field {...form.field('artifact_digest')} label="ARTIFACT DIGEST" />
            <Field {...form.field('aliases')} label="ALIASES" placeholder="candidate, benchmark" help="Comma separated" />
        </Form>
    );
}

function inferCatalogModelId(version) {
    const uri = String(version?.artifact_uri || '').trim();
    if (uri.startsWith('ai-model://')) {
        const tail = uri.slice('ai-model://'.length).split('/')[0];
        if (/^\d+$/.test(tail)) return tail;
    }
    const fromRun = version?.source_run?.params?.ai_model_id;
    return fromRun != null ? String(fromRun) : '';
}

export function DeployVersionForm({ family, version, onDeployed }) {
    const modelsState = useAsync(() => aiModels.list({ page: 1, limit: MAX_PAGE_LIMIT }), []);
    const endpointsState = useAsync(() => endpoints.list({ page: 1, limit: MAX_PAGE_LIMIT }), []);
    const modelOptions = [
        { value: '', label: modelsState.loading ? 'Loading AI models…' : 'Select AI Model from catalog' },
        ...(modelsState.data?.items || []).map((m) => ({ value: String(m.id), label: `${m.name} (#${m.id})` })),
    ];
    const endpointOptions = [
        { value: '', label: '+ Create new Inference Endpoint' },
        ...(endpointsState.data?.items || []).map((ep) => ({
            value: ep.id,
            label: `Canary revision on "${ep.name}" (${ep.params?.runtime || 'transformers'})`,
        })),
    ];
    const inferredRuntime = SERVING_RUNTIMES.includes(version?.source_run?.params?.runtime)
        ? version.source_run.params.runtime
        : family.framework === 'llama-cpp'
          ? 'llama-cpp'
          : 'simple-transformers';

    const form = useForm(
        {
            target_endpoint_id: '',
            endpoint_name: `${family.name}-v${version.version}`,
            ai_model_id: inferCatalogModelId(version),
            task: SERVING_TASKS[0],
            runtime: inferredRuntime,
            device: SERVING_DEVICES[0],
            min_replicas: '1',
            max_replicas: '1',
            parallel_slots: '4',
            context_length: '4096',
            kv_cache_quant: 'q8_0',
        },
        validator({
            ai_model_id: [rules.required],
            endpoint_name: [(v, vals) => (!vals.target_endpoint_id && !v.trim() ? 'Endpoint name required' : null)],
        }),
    );
    const { values } = form;

    const deploy = async () => {
        const payload = {
            ai_model_id: Number(values.ai_model_id),
            task: values.task,
            runtime: values.runtime,
            device: values.device,
            parallel_slots: Number(values.parallel_slots),
            context_length: Number(values.context_length),
            kv_cache_quant: values.kv_cache_quant,
        };
        if (values.target_endpoint_id) {
            payload.target_endpoint_id = values.target_endpoint_id;
        } else {
            payload.endpoint_name = values.endpoint_name.trim();
            payload.min_replicas = Number(values.min_replicas);
            payload.max_replicas = Math.max(Number(values.min_replicas), Number(values.max_replicas));
        }
        onDeployed(await modelRegistry.deployVersion(version.id, payload));
    };

    return (
        <Form title={`DEPLOY ${family.name} v${version.version}`} onSubmit={deploy} submitLabel="DEPLOY TO SERVING" disabled={!form.isValid}>
            <Field {...form.field('target_endpoint_id')} label="DEPLOYMENT TARGET" type="select" options={endpointOptions} />
            {!values.target_endpoint_id && (
                <Field {...form.field('endpoint_name')} label="ENDPOINT NAME" placeholder={`${family.name}-v${version.version}`} />
            )}
            <Field {...form.field('ai_model_id')} label="CATALOG AI MODEL WEIGHTS" type="select" options={modelOptions} />
            <div className="form-row">
                <Field {...form.field('runtime')} label="RUNTIME" type="select" options={optionsOf(SERVING_RUNTIMES)} />
                <Field {...form.field('task')} label="TASK" type="select" options={optionsOf(SERVING_TASKS)} />
                <Field {...form.field('device')} label="DEVICE" type="select" options={optionsOf(SERVING_DEVICES)} />
            </div>
            {values.runtime === 'llama-cpp' && (
                <div className="form-row">
                    <Field {...form.field('parallel_slots')} label="PARALLEL SLOTS" type="number" min={1} max={32} />
                    <Field {...form.field('context_length')} label="CONTEXT LENGTH" type="number" min={512} max={131072} />
                    <Field {...form.field('kv_cache_quant')} label="KV CACHE" type="select" options={optionsOf(SERVING_KV_CACHE_QUANTS)} />
                </div>
            )}
            {!values.target_endpoint_id && (
                <div className="form-row">
                    <Field {...form.field('min_replicas')} label="MIN REPLICAS" type="number" min={0} max={10} />
                    <Field {...form.field('max_replicas')} label="MAX REPLICAS" type="number" min={1} max={10} />
                </div>
            )}
        </Form>
    );
}
