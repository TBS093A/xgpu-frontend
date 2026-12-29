import React, { useCallback, useEffect, useRef, useState } from 'react';
import { aiModels, jobs } from '../../../services';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { rules, validator } from '../../../utils/validation';
import { FileDrop } from '../../forms/FileDrop';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { FilterSelect, ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { Badge, DetailRows, Message, Modal, Spinner, StatusText, Tabs, errorText } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { StorageSummaryBar } from '../StorageSummaryBar';
import {
    RenameForm,
    UploadProgress,
    deleteAction,
    useActionRunner,
    useModal,
    useCanManage,
    useUpload,
} from '../common';

const ACTIVE_PULL_STATUSES = new Set(['PENDING', 'RUNNING']);

const HF_TASK_OPTIONS = [
    { value: '', label: 'All tasks' },
    { value: 'text-generation', label: 'Text generation (LLM)' },
    { value: 'feature-extraction', label: 'Embeddings' },
    { value: 'text-to-image', label: 'Image generation (Diffusers)' },
    { value: 'automatic-speech-recognition', label: 'Speech recognition (Whisper)' },
    { value: 'image-to-text', label: 'Image to text (Caption / OCR)' },
    { value: 'image-classification', label: 'Image classification' },
    { value: 'text-classification', label: 'Text classification' },
];

const HF_GGUF_PRESETS = [
    { label: 'All files', pattern: '' },
    { label: 'GGUF Q4_K_M (Fastest · 4-bit)', pattern: '*q4_k_m.gguf' },
    { label: 'GGUF Q5_K_M (Balanced · 5-bit)', pattern: '*q5_k_m.gguf' },
    { label: 'GGUF Q8_0 (Near-lossless · 8-bit)', pattern: '*q8_0.gguf' },
];

const NEW_MODEL_TABS = [
    { id: 'upload', label: 'Upload Files' },
    { id: 'huggingface', label: 'Pull from Hugging Face' },
];

const FALLBACK_ARCHITECTURES = [
    { value: 'LLM', label: 'LLM', description: 'Autoregressive language models (Qwen, Llama, Mistral, DeepSeek, GGUF)' },
    { value: 'DLLM', label: 'dLLM', description: 'Diffusion language models (LLaDA, Dream, Mercury, MDLM)' },
    { value: 'LNN', label: 'LNN', description: 'Liquid Neural Networks & LFM (LiquidAI, LTC, CfC)' },
    { value: 'SSM', label: 'SSM / Hybrid', description: 'State-space & recurrent models (Mamba, Jamba, RWKV)' },
    { value: 'VLM', label: 'VLM / Multimodal', description: 'Vision & audio-language models (Gemma-4, Qwen-VL, LLaVA)' },
    { value: 'DIFFUSION', label: 'Diffusion', description: 'Image & video generators (SD-Turbo, SDXL, Flux, ControlNet)' },
    { value: 'AUDIO', label: 'Audio / Speech', description: 'ASR, TTS & audio synthesis (Whisper, Kokoro, XTTS)' },
    { value: 'EMBEDDING', label: 'Embedding', description: 'Dense encoders & rerankers for RAG (BGE, E5, Nomic)' },
    { value: 'OTHER', label: 'Other', description: 'Custom or general-purpose architectures' },
];

const FALLBACK_TASKS = [
    { value: 'text-generation', label: 'Text Generation' },
    { value: 'text-to-image', label: 'Image Generation' },
    { value: 'image-text-to-text', label: 'Multimodal / Vision' },
    { value: 'feature-extraction', label: 'Embeddings / RAG' },
    { value: 'automatic-speech-recognition', label: 'Speech (ASR)' },
    { value: 'text-to-speech', label: 'Audio / TTS' },
    { value: 'text-classification', label: 'Text Classification' },
    { value: 'image-classification', label: 'Image Classification' },
    { value: 'video-generation', label: 'Video Generation' },
    { value: 'other', label: 'Other' },
];

const ARCH_TONE = {
    LLM: 'info',
    DLLM: 'warning',
    LNN: 'success',
    SSM: 'info',
    VLM: 'warning',
    DIFFUSION: 'success',
    AUDIO: 'neutral',
    EMBEDDING: 'neutral',
    OTHER: 'neutral',
};

const archLabel = (value, list = FALLBACK_ARCHITECTURES) =>
    list.find((item) => item.value === value)?.label || value || 'Other';

const taskLabel = (value, list = FALLBACK_TASKS) =>
    list.find((item) => item.value === value)?.label || value || 'Other';

function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
    }
    return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatCompactCount(count) {
    if (!count) return '0';
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
    if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
    return String(count);
}

function splitPatterns(raw) {
    return raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

function CreateAiModelForm({ architectures, tasks, onCreated }) {
    const form = useForm(
        { name: '', architecture: '', task: '', is_public: false },
        validator({ name: [rules.required] }),
    );
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const create = async () => {
        const { name, architecture, task, is_public } = form.values;
        onCreated(
            await upload((onProgress) =>
                aiModels.createWithFiles(
                    {
                        name: name.trim(),
                        is_public,
                        architecture: architecture || undefined,
                        task: task || undefined,
                        files,
                    },
                    onProgress,
                ),
            ),
        );
    };

    return (
        <Form title="NEW AI MODEL" onSubmit={create} submitLabel="CREATE" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" />
            <Field
                {...form.field('architecture')}
                type="select"
                label="MODEL FAMILY / ARCHITECTURE"
                options={[
                    { value: '', label: 'Auto-detect from name' },
                    ...architectures.map((a) => ({ value: a.value, label: `${a.label} — ${a.description || a.value}` })),
                ]}
            />
            <Field
                {...form.field('task')}
                type="select"
                label="USE CASE / TASK"
                options={[
                    { value: '', label: 'Auto-detect from family / name' },
                    ...tasks.map((t) => ({ value: t.value, label: t.label })),
                ]}
            />
            <Field {...form.field('is_public')} type="checkbox" label="Public (every user can see and use it)" />
            <FileDrop name="ai-files" label="FILES" files={files} onChange={setFiles} multiple folder />
            <UploadProgress value={progress} />
        </Form>
    );
}

const isDiffusionModel = (model) =>
    model?.architecture === 'DIFFUSION' || model?.task === 'text-to-image';

function GenerateImageModal({ model, onSubmitted }) {
    const isFast = /turbo|lightning|lcm|schnell/i.test(model?.name || '');
    const form = useForm(
        {
            prompt: 'A futuristic GPU data center glowing in neon cyan, cinematic lighting, 8k photorealistic',
            negative_prompt: '',
            images: '1',
            steps: isFast ? '4' : '25',
            guidance_scale: isFast ? '0' : '7',
            width: '512',
            height: '512',
            seed: '42',
        },
        validator({
            prompt: [rules.required],
            images: [rules.required, (v) => (Number(v) >= 1 && Number(v) <= 100 ? null : '1 to 100 images')],
            steps: [rules.required, (v) => (Number(v) >= 1 && Number(v) <= 200 ? null : '1 to 200 steps')],
        }),
    );

    const submit = async () => {
        const count = Number(form.values.images);
        const params = {
            ai_model_id: model.id,
            mode: 'txt2img',
            prompts: [form.values.prompt.trim()],
            images: count,
            images_per_task: Math.min(count, 10),
            steps: Number(form.values.steps),
            guidance_scale: Number(form.values.guidance_scale),
            width: Number(form.values.width),
            height: Number(form.values.height),
            seed: Number(form.values.seed) || 0,
        };
        if (form.values.negative_prompt.trim()) {
            params.negative_prompt = form.values.negative_prompt.trim();
        }
        const job = await jobs.submit({ workload_type: 'image-generation', params });
        onSubmitted(job);
    };

    return (
        <Form
            title={`GENERATE IMAGE: ${model.name}`}
            onSubmit={submit}
            submitLabel="START GENERATION JOB"
            disabled={!form.isValid}
        >
            <Field
                {...form.field('prompt')}
                label="PROMPT"
                placeholder="Describe the image to generate…"
                help={isFast ? 'Detected fast/turbo diffusion model — preset to 4 steps, guidance 0.' : undefined}
            />
            <Field
                {...form.field('negative_prompt')}
                label="NEGATIVE PROMPT (OPTIONAL)"
                placeholder="blurry, low quality, watermark"
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
                <Field {...form.field('images')} label="IMAGES" type="number" min={1} max={100} />
                <Field {...form.field('steps')} label="STEPS" type="number" min={1} max={200} />
                <Field {...form.field('guidance_scale')} label="GUIDANCE" type="number" min={0} max={30} step={0.5} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
                <Field {...form.field('width')} label="WIDTH" type="number" min={64} max={2048} step={8} />
                <Field {...form.field('height')} label="HEIGHT" type="number" min={64} max={2048} step={8} />
                <Field {...form.field('seed')} label="SEED" type="number" min={0} />
            </div>
        </Form>
    );
}

function CategorizeAiModelForm({ model, architectures, tasks, onSaved }) {
    const form = useForm({
        architecture: model.architecture || 'OTHER',
        task: model.task || 'other',
    });

    const save = async () => {
        await onSaved({ architecture: form.values.architecture, task: form.values.task });
    };

    return (
        <Form title={`CATEGORIZE ${model.name}`} onSubmit={save} submitLabel="SAVE CATEGORY">
            <Field
                {...form.field('architecture')}
                type="select"
                label="MODEL FAMILY / ARCHITECTURE"
                options={architectures.map((a) => ({ value: a.value, label: `${a.label} — ${a.description || a.value}` }))}
            />
            <Field
                {...form.field('task')}
                type="select"
                label="USE CASE / TASK"
                options={tasks.map((t) => ({ value: t.value, label: t.label }))}
            />
        </Form>
    );
}

function PullHuggingFacePanel({ architectures, tasks, onPulled }) {
    const [query, setQuery] = useState('');
    const [task, setTask] = useState('');
    const [modelArch, setModelArch] = useState('');
    const [modelTask, setModelTask] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searchError, setSearchError] = useState(null);
    const [selected, setSelected] = useState(null);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [name, setName] = useState('');
    const [revision, setRevision] = useState('main');
    const [allowPatterns, setAllowPatterns] = useState('');
    const [ignorePatterns, setIgnorePatterns] = useState('');
    const [hfToken, setHfToken] = useState('');
    const [isPublic, setIsPublic] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState(null);
    const requestSeq = useRef(0);

    const runSearch = useCallback(async (q, selectedTask, token) => {
        const seq = ++requestSeq.current;
        setLoading(true);
        setSearchError(null);
        try {
            const response = await aiModels.searchHuggingFace({
                q: q.trim(),
                task: selectedTask,
                limit: 15,
                hfToken: token.trim(),
            });
            if (seq !== requestSeq.current) return;
            setResults(Array.isArray(response?.items) ? response.items : []);
        } catch (err) {
            if (seq !== requestSeq.current) return;
            setSearchError(errorText(err));
        } finally {
            if (seq === requestSeq.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            runSearch(query, task, hfToken);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [query, task, hfToken, runSearch]);

    const chooseModel = (item) => {
        setSelected(item);
        setSubmitError(null);
        if (item.gated) setShowAdvanced(true);
    };

    const trimmedQuery = query.trim();
    const looksLikeRepoId = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmedQuery);
    const activeRepoId = selected?.repo_id || (looksLikeRepoId ? trimmedQuery : '');

    const startPull = async (event) => {
        event.preventDefault();
        if (!activeRepoId) return;
        setSubmitting(true);
        setSubmitError(null);
        try {
            const payload = {
                repo_id: activeRepoId,
                revision: revision.trim() || 'main',
                is_public: isPublic,
                background: true,
            };
            if (name.trim()) payload.name = name.trim();
            if (modelArch) payload.architecture = modelArch;
            if (modelTask || selected?.pipeline_tag) payload.task = modelTask || selected.pipeline_tag;
            const allow = splitPatterns(allowPatterns);
            const ignore = splitPatterns(ignorePatterns);
            if (allow.length) payload.allow_patterns = allow;
            if (ignore.length) payload.ignore_patterns = ignore;
            if (hfToken.trim()) payload.hf_token = hfToken.trim();

            const result = await aiModels.pullHuggingFace(payload);
            onPulled(result);
        } catch (err) {
            setSubmitError(errorText(err));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <form className="form" onSubmit={startPull}>
            <h2>PULL FROM HUGGING FACE HUB</h2>

            <div className="hf-search-bar">
                <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search Hugging Face models (e.g. Qwen2.5-0.5B, whisper, sdxl)..."
                    aria-label="Search Hugging Face models"
                />
                <select
                    value={task}
                    onChange={(event) => setTask(event.target.value)}
                    aria-label="Filter by task"
                >
                    {HF_TASK_OPTIONS.map((opt) => (
                        <option key={opt.value || 'all'} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>
                <button
                    type="button"
                    className="refresh-button"
                    onClick={() => runSearch(query, task, hfToken)}
                    disabled={loading}
                >
                    {loading ? <Spinner label="Searching" /> : <i className="fas fa-magnifying-glass" aria-hidden="true" />}
                    Search
                </button>
            </div>

            {searchError && <Message>{searchError}</Message>}

            <div className="hf-results" role="listbox" aria-label="Hugging Face search results">
                {loading && results.length === 0 ? (
                    <p>Searching Hugging Face Hub...</p>
                ) : results.length === 0 ? (
                    <p className="no-data">
                        No models found on Hugging Face Hub.
                        {looksLikeRepoId ? ` You can still pull "${trimmedQuery}" directly below.` : ''}
                    </p>
                ) : (
                    results.map((item) => {
                        const isSelected = selected?.repo_id === item.repo_id;
                        return (
                            <button
                                key={item.repo_id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                className={`hf-model-card${isSelected ? ' is-selected' : ''}`}
                                onClick={() => chooseModel(item)}
                            >
                                <div className="hf-model-card__head">
                                    <span className="hf-model-card__id">{item.repo_id}</span>
                                    <div>
                                        {item.pipeline_tag && <Badge tone="info">{item.pipeline_tag}</Badge>}{' '}
                                        {item.gated && <Badge tone="warning">Gated</Badge>}{' '}
                                        {item.private && <Badge tone="neutral">Private</Badge>}
                                    </div>
                                </div>
                                <div className="hf-model-card__meta">
                                    <span>
                                        <i className="fas fa-download" aria-hidden="true" /> {formatCompactCount(item.downloads)}
                                    </span>
                                    <span>
                                        <i className="fas fa-heart" aria-hidden="true" /> {formatCompactCount(item.likes)}
                                    </span>
                                    {item.library_name && <span>{item.library_name}</span>}
                                </div>
                            </button>
                        );
                    })
                )}
            </div>

            {activeRepoId && (
                <div className="hf-selected-summary">
                    <span>
                        Selected: <strong>{activeRepoId}</strong>
                        {selected?.gated && ' (requires HF access token)'}
                    </span>
                    <a
                        href={`https://huggingface.co/${activeRepoId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        View on HF <i className="fas fa-arrow-up-right-from-square" aria-hidden="true" />
                    </a>
                </div>
            )}

            {activeRepoId && (activeRepoId.toLowerCase().includes('gguf') || allowPatterns.toLowerCase().includes('gguf')) && (
                <div style={{ margin: '10px 0', padding: '8px 10px', borderRadius: 8, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.22)' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: 6 }}>
                        GGUF Quantization Filter (for high-speed llama-cpp runtime)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {HF_GGUF_PRESETS.map((preset) => {
                            const active = allowPatterns.trim().toLowerCase() === preset.pattern;
                            return (
                                <button
                                    key={preset.label}
                                    type="button"
                                    className={`xg-btn xg-btn--sm ${active ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                                    onClick={() => setAllowPatterns(preset.pattern)}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="hf-advanced-toggle">
                <button
                    type="button"
                    className="update-button"
                    onClick={() => setShowAdvanced((open) => !open)}
                >
                    <i className={`fas ${showAdvanced ? 'fa-chevron-up' : 'fa-sliders'}`} aria-hidden="true" />{' '}
                    {showAdvanced ? 'Hide options' : 'Options (name, revision, patterns, HF token)'}
                </button>
            </div>

            {showAdvanced && (
                <>
                    <Field
                        name="hf_name"
                        label="DISPLAY NAME (OPTIONAL)"
                        value={name}
                        onChange={setName}
                        placeholder={activeRepoId || 'Defaults to repository ID'}
                    />
                    <Field
                        name="hf_architecture"
                        type="select"
                        label="MODEL FAMILY / ARCHITECTURE"
                        value={modelArch}
                        onChange={setModelArch}
                        options={[
                            { value: '', label: 'Auto-detect from repository' },
                            ...architectures.map((a) => ({ value: a.value, label: a.label })),
                        ]}
                    />
                    <Field
                        name="hf_model_task"
                        type="select"
                        label="USE CASE / TASK"
                        value={modelTask}
                        onChange={setModelTask}
                        options={[
                            { value: '', label: 'Auto-detect from Hugging Face' },
                            ...tasks.map((t) => ({ value: t.value, label: t.label })),
                        ]}
                    />
                    <Field
                        name="hf_revision"
                        label="REVISION"
                        value={revision}
                        onChange={setRevision}
                        placeholder="main"
                    />
                    <Field
                        name="hf_allow"
                        label="ALLOW PATTERNS (OPTIONAL)"
                        value={allowPatterns}
                        onChange={setAllowPatterns}
                        placeholder="*.safetensors, *.json, tokenizer*"
                        help="Comma-separated globs. Leave blank to auto-pull PyTorch/safetensors weights."
                    />
                    <Field
                        name="hf_ignore"
                        label="IGNORE PATTERNS (OPTIONAL)"
                        value={ignorePatterns}
                        onChange={setIgnorePatterns}
                        placeholder="*.bin, *.onnx"
                    />
                    <Field
                        name="hf_token"
                        type="password"
                        label="HF ACCESS TOKEN (OPTIONAL)"
                        value={hfToken}
                        onChange={setHfToken}
                        placeholder="hf_..."
                        help="Required for gated/private models. Never stored or logged."
                    />
                </>
            )}

            <Field
                name="hf_public"
                type="checkbox"
                label="Public (every user can see and use it)"
                value={isPublic}
                onChange={setIsPublic}
            />

            {submitError && <Message>{submitError}</Message>}

            <button
                type="submit"
                className="submit-button"
                disabled={!activeRepoId || submitting}
            >
                {submitting ? 'STARTING PULL...' : activeRepoId ? `PULL ${activeRepoId}` : 'SELECT A MODEL TO PULL'}
            </button>
        </form>
    );
}

function NewAiModelModal({ initialTab = 'upload', architectures, tasks, onCreated, onPulled }) {
    const [tab, setTab] = useState(initialTab);

    return (
        <div>
            <div className="hf-modal-tabs">
                <Tabs tabs={NEW_MODEL_TABS} active={tab} onChange={setTab} label="Add AI Model Source" />
            </div>
            {tab === 'upload' ? (
                <CreateAiModelForm architectures={architectures} tasks={tasks} onCreated={onCreated} />
            ) : (
                <PullHuggingFacePanel architectures={architectures} tasks={tasks} onPulled={onPulled} />
            )}
        </div>
    );
}

function ModelPullsSection({ modelId, onPullFinished }) {
    const [pulls, setPulls] = useState([]);
    const onFinishedRef = useRef(onPullFinished);
    onFinishedRef.current = onPullFinished;

    useEffect(() => {
        let cancelled = false;
        let timerId = null;
        let hadActive = false;

        const poll = async () => {
            try {
                const rows = await aiModels.listPulls(modelId);
                if (cancelled) return;
                setPulls(rows);
                const active = rows.some((row) => ACTIVE_PULL_STATUSES.has(row.status));
                if (hadActive && !active) onFinishedRef.current?.();
                hadActive = active;
                if (active) timerId = window.setTimeout(poll, 2500);
            } catch {
                // Non-fatal: model detail itself remains usable even if pull history fails to load.
            }
        };

        poll();
        return () => {
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [modelId]);

    if (pulls.length === 0) return null;

    return (
        <>
            <h3>Hugging Face Pulls</h3>
            <ul className="file-list">
                {pulls.map((pull) => (
                    <li key={pull.id}>
                        <StatusText status={pull.status} /> <strong>{pull.repo_id}</strong>@{pull.revision} —{' '}
                        {pull.files_done}/{pull.files_total} files ({formatBytes(pull.bytes_downloaded)})
                        {pull.error && <div className="form-error">{pull.error}</div>}
                    </li>
                ))}
            </ul>
        </>
    );
}

function UploadFilesForm({ model, onUploaded }) {
    const [files, setFiles] = useState([]);
    const { progress, upload } = useUpload();

    const send = async () => {
        await upload((onProgress) => aiModels.uploadFiles(model, files, onProgress));
        setFiles([]);
        onUploaded();
        return `${files.length} file(s) uploaded`;
    };

    return (
        <Form title="UPLOAD FILES" onSubmit={send} submitLabel="UPLOAD" disabled={!files.length} className="inline-form">
            <FileDrop name={`ai-files-${model.id}`} files={files} onChange={setFiles} multiple folder />
            <UploadProgress value={progress} />
        </Form>
    );
}

const fileName = (model, key) => (key.startsWith(model.path) ? key.slice(model.path.length) : key);

const columns = [
    { label: 'Name', value: (model) => model.name },
    {
        label: 'Family',
        value: (model) => archLabel(model.architecture),
        render: (model) => (
            <Badge tone={ARCH_TONE[model.architecture] || 'neutral'}>{archLabel(model.architecture)}</Badge>
        ),
    },
    {
        label: 'Use Case',
        value: (model) => taskLabel(model.task),
        render: (model) => <Badge tone="neutral">{taskLabel(model.task)}</Badge>,
    },
    { label: 'Size', value: (model) => (model.size_bytes != null ? formatBytes(model.size_bytes) : '-') },
    { label: 'Visibility', value: (model) => (model.is_public ? 'Public' : 'Private') },
    { label: 'Owner', value: (model) => `user #${model.user_id}` },
];

const AIModelsDashboard = () => {
    const [selectedId, select] = useSelection();
    const { open: openTab } = useDashboard();
    const list = useResource(resources.aiModels, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage();
    const [taxonomy, setTaxonomy] = useState(null);
    const [taxReload, setTaxReload] = useState(0);

    useEffect(() => {
        let active = true;
        aiModels
            .taxonomy()
            .then((data) => {
                if (active) setTaxonomy(data);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [list.items.length, taxReload]);

    const architectures = taxonomy?.architectures?.length ? taxonomy.architectures : FALLBACK_ARCHITECTURES;
    const tasks = taxonomy?.tasks?.length ? taxonomy.tasks : FALLBACK_TASKS;
    const activeArch = list.query.filters.architecture || '';

    const selectArchitecture = (value) => {
        list.fetchPage({ page: 1, filters: { architecture: value } });
    };

    const togglePublic = run(async (model) => {
        await list.update(model.id, { is_public: !model.is_public });
        return `${model.name} is now ${model.is_public ? 'private' : 'public'}`;
    });

    const actions = (model) => {
        const generateAction = isDiffusionModel(model)
            ? [{ label: 'Generate Image', icon: 'fa-wand-magic-sparkles', onClick: () => open('generate', model) }]
            : [];
        return owns(model)
            ? [
                  ...generateAction,
                  { label: 'Categorize', icon: 'fa-tags', onClick: () => open('categorize', model) },
                  { label: model.is_public ? 'Make private' : 'Make public', icon: 'fa-globe', onClick: togglePublic },
                  { label: 'Rename', icon: 'fa-pen', onClick: () => open('rename', model) },
                  { label: 'Share', icon: 'fa-share-nodes', onClick: () => open('share', model) },
                  {
                      label: 'Delete',
                      icon: 'fa-trash',
                      className: 'delete-button',
                      onClick: run(async (item) => {
                          const msg = await deleteAction(list, { label: 'AI model', selectedId, select })(item);
                          setTaxReload((n) => n + 1);
                          return msg;
                      }),
                  },
              ]
            : [...generateAction, { label: 'Share', icon: 'fa-share-nodes', onClick: () => open('share', model) }];
    };

    const renderDetails = (model) => (
        <>
            <div className="xg-card__header" style={{ marginBottom: '0.5rem' }}>
                <h3>AI Model Details</h3>
                {isDiffusionModel(model) && (
                    <button
                        type="button"
                        className="xg-btn xg-btn--primary xg-btn--sm"
                        onClick={() => open('generate', model)}
                    >
                        <i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> Generate Image
                    </button>
                )}
            </div>
            <DetailRows
                rows={[
                    ['ID', model.id],
                    ['Name', model.name],
                    [
                        'Model Family',
                        <Badge key="arch" tone={ARCH_TONE[model.architecture] || 'neutral'}>
                            {archLabel(model.architecture, architectures)}
                        </Badge>,
                    ],
                    ['Use Case', <Badge key="task" tone="neutral">{taskLabel(model.task, tasks)}</Badge>],
                    ...(model.tags?.length
                        ? [
                              [
                                  'Tags',
                                  <span key="tags" className="model-tags-list">
                                      {model.tags.map((t) => (
                                          <Badge key={t} tone="neutral">
                                              {t}
                                          </Badge>
                                      ))}
                                  </span>,
                              ],
                          ]
                        : []),
                    ['Size', model.size_bytes != null ? formatBytes(model.size_bytes) : '-'],
                    ['Visibility', model.is_public ? 'Public' : 'Private'],
                    ['Owner', `user #${model.user_id}`],
                    ['Storage prefix', model.path],
                ]}
            />
            <ModelPullsSection modelId={model.id} onPullFinished={() => list.fetchDetail(model.id)} />
            <h3>Files</h3>
            {!model.files ? (
                <p>Loading files...</p>
            ) : model.files.length === 0 ? (
                <p>No files uploaded yet.</p>
            ) : (
                <ul className="file-list">
                    {model.files.map((file) => (
                        <li key={file.key}>
                            <a href={file.url} target="_blank" rel="noopener noreferrer">
                                <i className="fas fa-file" /> {fileName(model, file.key)}
                            </a>
                        </li>
                    ))}
                </ul>
            )}
            {model.upload && <UploadFilesForm model={model} onUploaded={() => list.fetchDetail(model.id)} />}
        </>
    );

    const finishModelAdd = (model) => {
        close();
        list.refresh();
        setTaxReload((n) => n + 1);
        select(model.id);
    };

    const toolbar = (
        <FilterSelect
            resource={list}
            name="task"
            allLabel="All use cases"
            label="Filter by use case"
            options={tasks.map((t) => ({
                value: t.value,
                label: t.count != null ? `${t.label} (${t.count})` : t.label,
            }))}
        />
    );

    return (
        <>
            <StorageSummaryBar section="ai_models" reloadKey={list.items.length + taxReload} />
            <nav className="model-taxonomy-tabs" aria-label="AI model families">
                <button
                    type="button"
                    className={`model-taxonomy-tabs__pill${activeArch === '' ? ' is-active' : ''}`}
                    onClick={() => selectArchitecture('')}
                >
                    <span>All</span>
                    {taxonomy?.total != null && <span className="model-taxonomy-tabs__count">{taxonomy.total}</span>}
                </button>
                {architectures.map((arch) => (
                    <button
                        key={arch.value}
                        type="button"
                        title={arch.description}
                        className={`model-taxonomy-tabs__pill${activeArch === arch.value ? ' is-active' : ''}`}
                        onClick={() => selectArchitecture(arch.value)}
                    >
                        <span>{arch.label}</span>
                        {arch.count != null && <span className="model-taxonomy-tabs__count">{arch.count}</span>}
                    </button>
                ))}
            </nav>
            <ResourceList
                title="AI Models"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                toolbar={toolbar}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={renderDetails}
                onCreate={() => open('create')}
                createLabel="New AI Model"
                emptyText="No AI models match this category."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'create' && (
                        <NewAiModelModal
                            initialTab="upload"
                            architectures={architectures}
                            tasks={tasks}
                            onCreated={finishModelAdd}
                            onPulled={({ model }) => finishModelAdd(model)}
                        />
                    )}
                    {modal.type === 'categorize' && (
                        <CategorizeAiModelForm
                            model={modal.item}
                            architectures={architectures}
                            tasks={tasks}
                            onSaved={async (patch) => {
                                await list.update(modal.item.id, patch);
                                setTaxReload((n) => n + 1);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'rename' && (
                        <RenameForm
                            title="RENAME AI MODEL"
                            initialName={modal.item.name}
                            onRename={async (name) => {
                                await list.update(modal.item.id, { name });
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'generate' && (
                        <GenerateImageModal
                            model={modal.item}
                            onSubmitted={(job) => {
                                close();
                                openTab('jobs', job.id);
                            }}
                        />
                    )}
                    {modal.type === 'share' && (
                        <ShareWithGroup kind="aiModels" objectId={modal.item.id} objectName={modal.item.name} />
                    )}
                </Modal>
            )}
        </>
    );
};

export default AIModelsDashboard;
