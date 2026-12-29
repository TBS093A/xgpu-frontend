import React, { useMemo, useState } from 'react';
import { servers } from '../../../services';
import { Form } from '../../forms/Form';

/** Fallback catalog used only before /servers/capabilities/catalog responds. */
export const FALLBACK_CAPABILITY_CATALOG = [
    { name: 'batch-inference', label: 'Batch Inference', category: 'AI', description: 'Offline HuggingFace batch inference' },
    { name: 'diloco', label: 'DiLoCo Distributed Training', category: 'AI', description: 'Low-communication distributed training' },
    { name: 'image-generation', label: 'Image Generation', category: 'AI', description: 'Diffusers txt2img / img2img / ControlNet' },
    { name: 'inference-server', label: 'Inference Server (Serving)', category: 'AI', description: 'Live LLM / model serving endpoints' },
    { name: 'lora-finetune', label: 'LoRA Fine-Tuning', category: 'AI', description: 'Supervised LoRA/QLoRA fine-tuning' },
    { name: 'model-quantize', label: 'Model Quantization (GGUF)', category: 'AI', description: 'Convert / quantize models to GGUF (Q4_K_M, Q5_K_M, Q8_0)' },
    { name: 'pytorch-ddp', label: 'PyTorch DDP Training', category: 'AI', description: 'Multi-node PyTorch torchrun DDP/FSDP' },
    { name: 'blender-render', label: 'Blender Render', category: 'RENDER', description: 'Distributed Cycles/EEVEE frame rendering' },
    { name: 'blender-synthetic', label: 'Blender Synthetic Data', category: 'RENDER', description: 'Domain-randomized synthetic dataset rendering' },
    { name: 'gltf-preview', label: 'glTF Preview', category: 'RENDER', description: 'Headless 3D preview generation' },
    { name: 'photogrammetry', label: 'Photogrammetry', category: 'RENDER', description: '3D reconstruction from photo sets' },
    { name: 'video-encode', label: 'Video Encode (FFmpeg)', category: 'RENDER', description: 'Encode image sequences to video' },
    { name: 'ci-runner', label: 'CI Runner', category: 'GENERAL', description: 'GPU CI job execution' },
    { name: 'container-batch', label: 'Container Batch', category: 'GENERAL', description: 'Generic container batch workload' },
];

export function capabilitiesForType(catalog, serverType) {
    const target = serverType === 'AI' ? 'AI' : 'RENDER';
    return (catalog || FALLBACK_CAPABILITY_CATALOG)
        .filter((item) => item.category === target)
        .map((item) => item.name);
}

/**
 * Checkbox grid for selecting workload capabilities tailored to instance type (AI vs RENDER),
 * with an optional toggle to include cross-type/general workloads and a reset-to-agent button.
 */
export function ServerCapabilitiesChecklist({
    catalog,
    serverType,
    selected = [],
    reported = null,
    isOverride = false,
    onChange,
    onResetToAgent = null,
    disabled = false,
}) {
    const [showOther, setShowOther] = useState(false);
    const items = catalog && catalog.length > 0 ? catalog : FALLBACK_CAPABILITY_CATALOG;
    const targetCategory = serverType === 'AI' ? 'AI' : 'RENDER';
    const selectedSet = useMemo(() => new Set(selected), [selected]);
    const reportedSet = useMemo(() => new Set(reported || []), [reported]);

    const primaryItems = useMemo(
        () => items.filter((item) => item.category === targetCategory),
        [items, targetCategory],
    );
    const otherItems = useMemo(
        () => items.filter((item) => item.category !== targetCategory),
        [items, targetCategory],
    );
    const knownNames = useMemo(() => new Set(items.map((item) => item.name)), [items]);
    const customSelected = useMemo(
        () => selected.filter((name) => !knownNames.has(name)),
        [selected, knownNames],
    );

    // Keep any already-checked cross-type capability visible so the operator never loses sight of it.
    const visibleOtherItems = useMemo(
        () => (showOther ? otherItems : otherItems.filter((item) => selectedSet.has(item.name))),
        [showOther, otherItems, selectedSet],
    );

    const toggle = (name) => {
        if (disabled) return;
        const next = new Set(selectedSet);
        if (next.has(name)) next.delete(name);
        else next.add(name);
        onChange(Array.from(next).sort());
    };

    const selectAllPrimary = () => {
        if (disabled) return;
        const next = new Set(selectedSet);
        primaryItems.forEach((item) => next.add(item.name));
        onChange(Array.from(next).sort());
    };

    const clearAll = () => {
        if (disabled) return;
        onChange([]);
    };

    const renderOption = (item) => {
        const checked = selectedSet.has(item.name);
        const isReported = reportedSet.has(item.name);
        return (
            <label
                key={item.name}
                style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '6px',
                    border: checked ? '1px solid var(--accent, #58a6ff)' : '1px solid var(--border, #30363d)',
                    background: checked ? 'rgba(88, 166, 255, 0.08)' : 'transparent',
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    fontSize: '0.85rem',
                }}
            >
                <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(item.name)}
                    style={{ marginTop: '0.15rem' }}
                />
                <span style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', minWidth: 0 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <strong>{item.label || item.name}</strong>
                        <code style={{ fontSize: '0.75rem', opacity: 0.75 }}>{item.name}</code>
                        {isReported && (
                            <span
                                className="gpu-live-badge is-idle"
                                style={{ fontSize: '0.68rem', padding: '0.05rem 0.35rem' }}
                                title="Reported by the node's agent on startup"
                            >
                                agent
                            </span>
                        )}
                    </span>
                    {item.description && (
                        <span className="xg-help" style={{ fontSize: '0.75rem', lineHeight: 1.25 }}>
                            {item.description}
                        </span>
                    )}
                </span>
            </label>
        );
    };

    return (
        <div data-testid="server-capabilities-editor" style={{ marginTop: '0.5rem', marginBottom: '0.75rem' }}>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.4rem',
                    marginBottom: '0.45rem',
                }}
            >
                <span style={{ fontSize: '0.8rem', fontWeight: 600, letterSpacing: '0.04em' }}>
                    WORKLOAD CAPABILITIES ({targetCategory})
                </span>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <button type="button" className="xg-btn xg-btn--ghost" disabled={disabled} onClick={selectAllPrimary}>
                        Select all {targetCategory}
                    </button>
                    <button type="button" className="xg-btn xg-btn--ghost" disabled={disabled} onClick={clearAll}>
                        Clear
                    </button>
                    {onResetToAgent && isOverride && (
                        <button type="button" className="xg-btn xg-btn--ghost" disabled={disabled} onClick={onResetToAgent}>
                            Reset to agent
                        </button>
                    )}
                </div>
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                    gap: '0.45rem',
                }}
            >
                {primaryItems.map(renderOption)}
            </div>

            {otherItems.length > 0 && (
                <div style={{ marginTop: '0.55rem' }}>
                    <button
                        type="button"
                        className="xg-btn xg-btn--ghost"
                        style={{ fontSize: '0.78rem', padding: '0.2rem 0.4rem' }}
                        onClick={() => setShowOther((v) => !v)}
                    >
                        {showOther
                            ? 'Hide other workload types'
                            : `Show other workload types (${otherItems.length})`}
                    </button>
                    {visibleOtherItems.length > 0 && (
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                                gap: '0.45rem',
                                marginTop: '0.4rem',
                            }}
                        >
                            {visibleOtherItems.map(renderOption)}
                        </div>
                    )}
                </div>
            )}

            {customSelected.length > 0 && (
                <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {customSelected.map((name) =>
                        renderOption({ name, label: name, category: 'GENERAL', description: 'Custom capability' }),
                    )}
                </div>
            )}

            <div className="xg-help" style={{ marginTop: '0.4rem' }}>
                Changes take effect immediately in the scheduler and persist across agent restarts until reset.
            </div>
        </div>
    );
}

/** Focused modal for toggling a node's capabilities directly from GPU Overview. */
export function ServerCapabilitiesModal({ server, catalog, onSaved }) {
    const [selected, setSelected] = useState(() => [...(server.capabilities || [])]);
    const [busy, setBusy] = useState(false);

    const submit = async () => {
        setBusy(true);
        try {
            onSaved(await servers.updateCapabilities(server.id, { capabilities: selected }));
        } finally {
            setBusy(false);
        }
    };

    const resetToAgent = async () => {
        setBusy(true);
        try {
            onSaved(await servers.updateCapabilities(server.id, { reset_to_agent: true }));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Form
            title={`CAPABILITIES: ${server.name}`}
            onSubmit={submit}
            submitLabel="SAVE CAPABILITIES"
            disabled={busy}
        >
            <ServerCapabilitiesChecklist
                catalog={catalog}
                serverType={server.type}
                selected={selected}
                reported={server.reported_capabilities}
                isOverride={server.capabilities_override != null}
                onChange={setSelected}
                onResetToAgent={resetToAgent}
                disabled={busy}
            />
        </Form>
    );
}
