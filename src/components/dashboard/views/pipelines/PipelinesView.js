import React, { useEffect, useState } from 'react';
import {
    JOB_STATUSES,
    aiModels,
    datasets,
    endpoints,
    isJobFinished,
    models3d,
    pipelines,
} from '../../../../services';
import { useResource } from '../../../../hooks/useResource';
import { resources } from '../../../../redux/resources';
import { formatDate, formatPercent, shortId } from '../../../../utils/format';
import { FilterSelect, ResourceList } from '../../../ResourceList';
import { Badge, DetailRows, Message, Modal, ProgressBar, StatusText, confirmed, errorText } from '../../../ui';
import { useDashboard, useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';

const LIST_POLL_MS = 8000;

const TEMPLATES = [
    {
        id: 'render-video',
        title: 'Blender Render → Video Encode',
        icon: 'fa-film',
        badge: '3D → MP4',
        description: 'Render frames across distributed GPUs and automatically encode an H.264/HEVC MP4 video.',
    },
    {
        id: 'lora-quantize',
        title: 'LoRA Fine-tune → GGUF Quantize',
        icon: 'fa-wand-magic-sparkles',
        badge: 'Train → GGUF → Registry',
        description: 'Fine-tune an LLM with LoRA, quantize to GGUF (Q4_K_M / Q8_0), and auto-register in Model Registry.',
    },
    {
        id: 'photogrammetry',
        title: 'Photogrammetry 3D Reconstruction',
        icon: 'fa-cubes',
        badge: 'Photos → .PLY 3D',
        description: 'Reconstruct a coloured 3D point cloud, Poisson mesh, or Gaussian splat from a sealed photo dataset.',
    },
    {
        id: 'custom',
        title: 'Custom Linear / DAG Pipeline',
        icon: 'fa-diagram-project',
        badge: 'JSON DAG',
        description: 'Define arbitrary multi-step linear or acyclic DAG steps with explicit upstream bindings.',
    },
];

const CUSTOM_EXAMPLE = JSON.stringify(
    [
        {
            id: 'render',
            workload_type: 'blender-render',
            params: { model_id: 1, frame_start: 1, frame_end: 6, samples: 16, device: 'CUDA' },
        },
        {
            id: 'encode',
            workload_type: 'video-encode',
            depends_on: ['render'],
            params: { fps: 24, codec: 'h264' },
        },
    ],
    null,
    2
);

function PipelineBuilderModal({ onSubmitted, onClose }) {
    const [template, setTemplate] = useState('render-video');
    const [name, setName] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);

    const [catalog, setCatalog] = useState({ models3d: [], aiModels: [], datasets: [] });
    useEffect(() => {
        let active = true;
        Promise.all([
            models3d.list({ page: 1, limit: 100 }).catch(() => ({ items: [] })),
            aiModels.list({ page: 1, limit: 100 }).catch(() => ({ items: [] })),
            datasets.list({ page: 1, limit: 100 }).catch(() => ({ items: [] })),
        ]).then(([m3, ai, ds]) => {
            if (!active) return;
            const blendModels = (m3.items || []).filter((m) => String(m.extension || '').toLowerCase() === 'blend');
            const aiList = ai.items || [];
            const sealedDs = (ds.items || []).filter((d) => d.sealed);
            setCatalog({ models3d: blendModels, aiModels: aiList, datasets: sealedDs });
            if (blendModels[0]) setModel3dId(String(blendModels[0].id));
            if (aiList[0]) setAiModelId(String(aiList[0].id));
            if (sealedDs[0]) setDatasetId(String(sealedDs[0].id));
        });
        return () => {
            active = false;
        };
    }, []);

    // Render -> Video params
    const [model3dId, setModel3dId] = useState('');
    const [frameStart, setFrameStart] = useState(1);
    const [frameEnd, setFrameEnd] = useState(12);
    const [samples, setSamples] = useState(16);
    const [fps, setFps] = useState(24);
    const [codec, setCodec] = useState('h264');

    // LoRA -> Quantize params
    const [aiModelId, setAiModelId] = useState('');
    const [datasetId, setDatasetId] = useState('');
    const [epochs, setEpochs] = useState(1);
    const [quantType, setQuantType] = useState('Q4_K_M');
    const [registryFamily, setRegistryFamily] = useState('');

    // Photogrammetry params
    const [photoMethod, setPhotoMethod] = useState('points');
    const [photoQuality, setPhotoQuality] = useState('medium');

    // Custom DAG JSON
    const [customStepsJson, setCustomStepsJson] = useState(CUSTOM_EXAMPLE);

    const buildSteps = () => {
        if (template === 'render-video') {
            if (!model3dId) throw new Error('Select a .blend 3D model first');
            return {
                defaultName: `Render → Video (model #${model3dId})`,
                steps: [
                    {
                        workload_type: 'blender-render',
                        params: {
                            model_id: Number(model3dId),
                            frame_start: Number(frameStart),
                            frame_end: Number(frameEnd),
                            samples: Number(samples),
                            device: 'CUDA',
                        },
                    },
                    {
                        workload_type: 'video-encode',
                        params: { fps: Number(fps), codec },
                    },
                ],
            };
        }
        if (template === 'lora-quantize') {
            if (!aiModelId || !datasetId) throw new Error('Select a base AI model and a sealed dataset');
            const quantParams = { quant_type: quantType };
            if (registryFamily.trim()) quantParams.register_family_name = registryFamily.trim();
            return {
                defaultName: `LoRA → ${quantType} GGUF (model #${aiModelId})`,
                steps: [
                    {
                        workload_type: 'lora-finetune',
                        params: {
                            ai_model_id: Number(aiModelId),
                            dataset_id: Number(datasetId),
                            epochs: Number(epochs),
                        },
                    },
                    {
                        workload_type: 'model-quantize',
                        params: quantParams,
                    },
                ],
            };
        }
        if (template === 'photogrammetry') {
            if (!datasetId) throw new Error('Select a sealed photo dataset (min 3 images)');
            return {
                defaultName: `Photogrammetry (${photoMethod}, dataset #${datasetId})`,
                steps: [
                    {
                        workload_type: 'photogrammetry',
                        params: {
                            dataset_id: Number(datasetId),
                            method: photoMethod,
                            quality: photoQuality,
                        },
                    },
                ],
            };
        }
        const parsed = JSON.parse(customStepsJson);
        if (!Array.isArray(parsed) || parsed.length === 0) {
            throw new Error('Custom steps must be a non-empty JSON array');
        }
        return { defaultName: 'Custom pipeline', steps: parsed };
    };

    const submit = async (e) => {
        e.preventDefault();
        setError(null);
        setSubmitting(true);
        try {
            const { defaultName, steps } = buildSteps();
            const created = await pipelines.submit({
                name: name.trim() || defaultName,
                steps,
            });
            onSubmitted(created);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal onClose={onClose} label="New Pipeline">
            <h3>Launch multi-step pipeline</h3>
            <p className="xg-help">
                Pick a 1-click workflow template or compose a custom DAG. Upstream results (renders, fine-tuned models,
                datasets) automatically flow into downstream steps.
            </p>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '0.55rem',
                    marginBottom: '0.9rem',
                }}
            >
                {TEMPLATES.map((tpl) => {
                    const active = template === tpl.id;
                    return (
                        <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setTemplate(tpl.id)}
                            style={{
                                textAlign: 'left',
                                padding: '0.65rem 0.75rem',
                                borderRadius: 8,
                                cursor: 'pointer',
                                color: 'inherit',
                                background: active ? 'rgba(99, 102, 241, 0.16)' : 'rgba(255,255,255,0.02)',
                                border: active
                                    ? '1px solid var(--xg-accent, #6366f1)'
                                    : '1px solid var(--xg-border, rgba(128,128,128,0.25))',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                <strong>
                                    <i className={`fas ${tpl.icon}`} aria-hidden="true" /> {tpl.title}
                                </strong>
                            </div>
                            <div style={{ marginTop: 4 }}>
                                <Badge tone={active ? 'info' : 'neutral'}>{tpl.badge}</Badge>
                            </div>
                            <div className="xg-help" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                                {tpl.description}
                            </div>
                        </button>
                    );
                })}
            </div>

            {error && <Message type="error">{error}</Message>}

            <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <label>
                    Pipeline name (optional)
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Auto-named from template if empty"
                        maxLength={200}
                    />
                </label>

                {template === 'render-video' && (
                    <>
                        <label>
                            3D Scene (.blend)
                            <select value={model3dId} onChange={(e) => setModel3dId(e.target.value)} required>
                                <option value="">Select .blend model…</option>
                                {catalog.models3d.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        #{m.id} {m.name} (.{m.extension})
                                    </option>
                                ))}
                            </select>
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem' }}>
                            <label>
                                Frame start
                                <input type="number" min={1} value={frameStart} onChange={(e) => setFrameStart(e.target.value)} />
                            </label>
                            <label>
                                Frame end
                                <input type="number" min={1} value={frameEnd} onChange={(e) => setFrameEnd(e.target.value)} />
                            </label>
                            <label>
                                Samples
                                <input type="number" min={1} max={4096} value={samples} onChange={(e) => setSamples(e.target.value)} />
                            </label>
                            <label>
                                FPS
                                <input type="number" min={1} max={120} value={fps} onChange={(e) => setFps(e.target.value)} />
                            </label>
                            <label>
                                Codec
                                <select value={codec} onChange={(e) => setCodec(e.target.value)}>
                                    <option value="h264">H.264 (MP4)</option>
                                    <option value="h265">H.265 / HEVC</option>
                                    <option value="vp9">VP9</option>
                                </select>
                            </label>
                        </div>
                    </>
                )}

                {template === 'lora-quantize' && (
                    <>
                        <label>
                            Base AI Model
                            <select value={aiModelId} onChange={(e) => setAiModelId(e.target.value)} required>
                                <option value="">Select AI model…</option>
                                {catalog.aiModels.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        #{m.id} {m.name} ({m.architecture || 'OTHER'})
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Training Dataset (sealed)
                            <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} required>
                                <option value="">Select sealed dataset…</option>
                                {catalog.datasets.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        #{d.id} {d.name} ({d.file_count} files)
                                    </option>
                                ))}
                            </select>
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
                            <label>
                                LoRA Epochs
                                <input type="number" min={1} max={50} value={epochs} onChange={(e) => setEpochs(e.target.value)} />
                            </label>
                            <label>
                                Target GGUF Quant
                                <select value={quantType} onChange={(e) => setQuantType(e.target.value)}>
                                    <option value="Q4_K_M">Q4_K_M (fast &amp; compact)</option>
                                    <option value="Q5_K_M">Q5_K_M (balanced)</option>
                                    <option value="Q8_0">Q8_0 (near-lossless)</option>
                                    <option value="IQ4_XS">IQ4_XS (ultra-compact)</option>
                                </select>
                            </label>
                            <label>
                                Auto-register Registry Family
                                <input
                                    type="text"
                                    value={registryFamily}
                                    onChange={(e) => setRegistryFamily(e.target.value)}
                                    placeholder="Optional family name"
                                />
                            </label>
                        </div>
                    </>
                )}

                {template === 'photogrammetry' && (
                    <>
                        <label>
                            Photo Dataset (sealed, min 3 images)
                            <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} required>
                                <option value="">Select photo dataset…</option>
                                {catalog.datasets.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        #{d.id} {d.name} ({d.file_count} files)
                                    </option>
                                ))}
                            </select>
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                            <label>
                                Reconstruction method
                                <select value={photoMethod} onChange={(e) => setPhotoMethod(e.target.value)}>
                                    <option value="points">Points (COLMAP sparse point cloud — CPU/GPU)</option>
                                    <option value="mesh">Mesh (COLMAP dense + Poisson — CUDA)</option>
                                    <option value="splat">Gaussian Splat (nerfstudio splatfacto — CUDA)</option>
                                </select>
                            </label>
                            <label>
                                Quality preset
                                <select value={photoQuality} onChange={(e) => setPhotoQuality(e.target.value)}>
                                    <option value="low">Low (fast preview)</option>
                                    <option value="medium">Medium</option>
                                    <option value="high">High</option>
                                    <option value="extreme">Extreme</option>
                                </select>
                            </label>
                        </div>
                    </>
                )}

                {template === 'custom' && (
                    <label>
                        Steps JSON (linear or DAG with <code>id</code> + <code>depends_on</code>)
                        <textarea
                            rows={10}
                            value={customStepsJson}
                            onChange={(e) => setCustomStepsJson(e.target.value)}
                            style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}
                        />
                    </label>
                )}

                <div className="details-actions" style={{ justifyContent: 'flex-end', marginTop: '0.4rem' }}>
                    <button type="button" onClick={onClose}>
                        Cancel
                    </button>
                    <button type="submit" className="primary-button" disabled={submitting}>
                        <i className="fas fa-play" aria-hidden="true" /> {submitting ? 'Submitting…' : 'Launch Pipeline'}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

function PipelineDetails({ pipeline, onCancel }) {
    const { open } = useDashboard();
    const [serveStatus, setServeStatus] = useState(null);
    const [serveErr, setServeErr] = useState(null);
    const steps = pipeline.steps || [];

    const quickServe = async (aiModelId) => {
        setServeErr(null);
        setServeStatus('Creating endpoint…');
        try {
            const ep = await endpoints.create({
                name: `pipeline-${shortId(pipeline.id)}-m${aiModelId}`,
                params: {
                    ai_model_id: aiModelId,
                    task: 'text-generation',
                    runtime: 'llama-cpp',
                    device: 'CUDA',
                },
                min_replicas: 1,
                max_replicas: 1,
            });
            setServeStatus(`Endpoint "${ep.name}" created`);
            open('serving', ep.id);
        } catch (err) {
            setServeStatus(null);
            setServeErr(errorText(err));
        }
    };

    return (
        <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>
                    {pipeline.name || `Pipeline ${shortId(pipeline.id)}`} <Badge tone="info">{pipeline.mode}</Badge>
                </h3>
                {!isJobFinished(pipeline) && (
                    <button type="button" className="delete-button" onClick={() => onCancel(pipeline)}>
                        Cancel pipeline
                    </button>
                )}
            </div>

            <DetailRows
                rows={[
                    ['ID', <code>{pipeline.id}</code>],
                    ['Status', <StatusText key="st" status={pipeline.status} />],
                    ['Steps', `${steps.filter((s) => s.job?.status === 'SUCCEEDED').length} / ${steps.length} succeeded`],
                    ['Created', formatDate(pipeline.created_at)],
                    ['Finished', pipeline.finished_at ? formatDate(pipeline.finished_at) : '-'],
                    ...(pipeline.error ? [['Error', <span key="err" className="task-error">{pipeline.error}</span>]] : []),
                ]}
            />

            {serveStatus && <Message type="success">{serveStatus}</Message>}
            {serveErr && <Message type="error">{serveErr}</Message>}

            <h4>Pipeline Steps</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {steps.map((step) => {
                    const job = step.job;
                    const res = job?.result || {};
                    return (
                        <div
                            key={step.id || step.index}
                            className="xg-card"
                            style={{ padding: '0.7rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <div>
                                    <strong>
                                        Step {step.index + 1}: {step.workload_type}
                                    </strong>
                                    {step.id && (
                                        <>
                                            {' '}
                                            <code>{step.id}</code>
                                        </>
                                    )}
                                    {step.depends_on?.length > 0 && (
                                        <span className="xg-help" style={{ marginLeft: 6, fontSize: '0.8rem' }}>
                                            after: {step.depends_on.join(', ')}
                                        </span>
                                    )}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    {job ? <StatusText status={job.status} /> : <Badge tone="neutral">WAITING</Badge>}
                                    {job && (
                                        <button type="button" className="link-button" onClick={() => open('jobs', job.id)}>
                                            Job {shortId(job.id)} →
                                        </button>
                                    )}
                                </div>
                            </div>

                            {job && (
                                <>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <div style={{ flex: 1 }}>
                                            <ProgressBar value={job.progress} />
                                        </div>
                                        <span style={{ fontSize: '0.82rem' }}>{formatPercent(job.progress)}</span>
                                    </div>
                                    {job.stage && (
                                        <div className="xg-help" style={{ fontSize: '0.8rem' }}>
                                            {job.stage}
                                        </div>
                                    )}
                                    {job.error && <div className="task-error">{job.error}</div>}
                                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                        {res.render_id != null && (
                                            <button type="button" className="update-button" onClick={() => open('renders', res.render_id)}>
                                                <i className="fas fa-film" aria-hidden="true" /> Open Render #{res.render_id}
                                            </button>
                                        )}
                                        {res.three_d_model_id != null && (
                                            <button type="button" className="update-button" onClick={() => open('3d-models', res.three_d_model_id)}>
                                                <i className="fas fa-cube" aria-hidden="true" /> View 3D Model #{res.three_d_model_id}
                                            </button>
                                        )}
                                        {res.dataset_id != null && (
                                            <button type="button" className="update-button" onClick={() => open('datasets', res.dataset_id)}>
                                                <i className="fas fa-database" aria-hidden="true" /> Open Dataset #{res.dataset_id}
                                            </button>
                                        )}
                                        {res.ai_model_id != null && (
                                            <>
                                                <button type="button" className="update-button" onClick={() => open('ai-models', res.ai_model_id)}>
                                                    <i className="fas fa-robot" aria-hidden="true" /> Open AI Model #{res.ai_model_id}
                                                </button>
                                                <button type="button" className="primary-button" onClick={() => quickServe(res.ai_model_id)}>
                                                    <i className="fas fa-bolt" aria-hidden="true" /> Serve Model #{res.ai_model_id}
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    );
                })}
            </div>
        </>
    );
}

const columns = [
    { label: 'Pipeline', value: (p) => p.name || shortId(p.id) },
    { label: 'Mode', value: (p) => p.mode || 'linear', render: (p) => <Badge tone="info">{p.mode || 'linear'}</Badge> },
    {
        label: 'Flow',
        value: (p) => (p.steps || []).map((s) => s.workload_type).join(' → '),
        render: (p) => (
            <span style={{ fontSize: '0.85rem' }}>{(p.steps || []).map((s) => s.workload_type).join(' → ')}</span>
        ),
    },
    { label: 'Status', value: (p) => p.status, render: (p) => <StatusText status={p.status} /> },
    {
        label: 'Progress',
        value: (p) => {
            const steps = p.steps || [];
            if (!steps.length) return 0;
            return steps.reduce((sum, s) => sum + (s.job?.progress || 0), 0) / steps.length;
        },
        render: (p) => {
            const steps = p.steps || [];
            const val = steps.length ? steps.reduce((sum, s) => sum + (s.job?.progress || 0), 0) / steps.length : 0;
            return <ProgressBar value={val} />;
        },
    },
    { label: 'Created', value: (p) => formatDate(p.created_at) },
];

export default function PipelinesDashboard() {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.pipelines, { selectedId, pollMs: LIST_POLL_MS });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const cancel = run(async (pipeline) => {
        if (!confirmed(`Cancel pipeline "${pipeline.name || shortId(pipeline.id)}"?`)) return null;
        list.upserted(await pipelines.cancel(pipeline.id));
        return `Pipeline ${shortId(pipeline.id)} cancelled`;
    });

    const actions = (pipeline) => [
        { label: 'Cancel', className: 'delete-button', onClick: cancel, disabled: isJobFinished(pipeline) },
    ];

    const filters = (
        <FilterSelect resource={list} name="status" options={JOB_STATUSES} allLabel="All statuses" label="Filter by status" />
    );

    return (
        <>
            <ResourceList
                title="Pipelines"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                toolbar={filters}
                renderDetails={(pipeline) => <PipelineDetails key={pipeline.id} pipeline={pipeline} onCancel={cancel} />}
                onCreate={() => open('create')}
                createLabel="New Pipeline"
                emptyText="No multi-step pipelines yet."
                emptyIcon="fa-diagram-project"
                emptyHint="Launch a 1-click Blender Render → Video Encode, LoRA → GGUF Quantize, or Photogrammetry pipeline."
            />
            {modal?.type === 'create' && (
                <PipelineBuilderModal
                    onClose={close}
                    onSubmitted={(created) => {
                        close();
                        list.refresh();
                        select(created.id);
                    }}
                />
            )}
        </>
    );
}
