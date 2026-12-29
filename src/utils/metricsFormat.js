// Single source of truth for human-readable metric labels (zero underscores), units, formatting,
// and Node/GPU hardware grouping across Experiments, Serving, and Stress Tests.

export const METRIC_META = {
    cluster_tokens_per_second: { label: 'Cluster Throughput', short: 'Cluster tok/s', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    avg_tokens_per_second: { label: 'Avg Throughput', short: 'Avg tok/s', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    tokens_per_second: { label: 'Throughput', short: 'Throughput', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    p50_tokens_per_second: { label: 'Median Throughput (p50)', short: 'Median tok/s', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    peak_tokens_per_second: { label: 'Peak Throughput', short: 'Peak tok/s', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    avg_decode_tokens_per_second: { label: 'Decode Speed', short: 'Decode tok/s', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    decode_tokens_per_second: { label: 'Decode Speed', short: 'Decode tok/s', unit: 'tok/s', decimals: 2, higherIsBetter: true },
    ttft_ms: { label: 'Time to First Token', short: 'TTFT', unit: 'ms', decimals: 1, higherIsBetter: false },
    ttft_p50_ms: { label: 'TTFT (p50)', short: 'TTFT p50', unit: 'ms', decimals: 1, higherIsBetter: false },
    ttft_p95_ms: { label: 'TTFT (p95)', short: 'TTFT p95', unit: 'ms', decimals: 1, higherIsBetter: false },
    ttft_p99_ms: { label: 'TTFT (p99)', short: 'TTFT p99', unit: 'ms', decimals: 1, higherIsBetter: false },
    latency_ms: { label: 'Request Latency', short: 'Latency', unit: 'ms', decimals: 1, higherIsBetter: false },
    latency_p50_ms: { label: 'Latency (p50)', short: 'Lat p50', unit: 'ms', decimals: 1, higherIsBetter: false },
    latency_p95_ms: { label: 'Latency (p95)', short: 'Lat p95', unit: 'ms', decimals: 1, higherIsBetter: false },
    latency_p99_ms: { label: 'Latency (p99)', short: 'Lat p99', unit: 'ms', decimals: 1, higherIsBetter: false },
    queue_wait_ms: { label: 'Queue Wait', short: 'Queue Wait', unit: 'ms', decimals: 1, higherIsBetter: false },
    queue_wait_p50_ms: { label: 'Queue Wait (p50)', short: 'Queue p50', unit: 'ms', decimals: 1, higherIsBetter: false },
    queue_wait_p95_ms: { label: 'Queue Wait (p95)', short: 'Queue p95', unit: 'ms', decimals: 1, higherIsBetter: false },
    inter_token_latency_ms: { label: 'Inter-Token Latency', short: 'ITL', unit: 'ms/tok', decimals: 1, higherIsBetter: false },
    avg_inter_token_latency_ms: { label: 'Inter-Token Latency', short: 'ITL', unit: 'ms/tok', decimals: 1, higherIsBetter: false },
    peak_vram_mb: { label: 'Peak VRAM', short: 'Peak VRAM', unit: 'MB', decimals: 0, higherIsBetter: false },
    requests_per_second: { label: 'Request Rate', short: 'Req/s', unit: 'req/s', decimals: 3, higherIsBetter: true },
    error_rate: { label: 'Error Rate', short: 'Errors', unit: '%', decimals: 1, scale: 100, higherIsBetter: false },
    duration_seconds: { label: 'Duration', short: 'Duration', unit: 's', decimals: 1 },
    total_prompt_tokens: { label: 'Prompt Tokens', short: 'Prompt Tok', unit: 'tok', decimals: 0 },
    total_completion_tokens: { label: 'Generated Tokens', short: 'Gen Tok', unit: 'tok', decimals: 0 },
    completion_tokens: { label: 'Generated Tokens', short: 'Gen Tok', unit: 'tok', decimals: 0 },
    total_requests: { label: 'Total Requests', short: 'Requests', unit: '', decimals: 0 },
    succeeded: { label: 'Succeeded', short: 'OK', unit: '', decimals: 0 },
    failed: { label: 'Failed', short: 'Failed', unit: '', decimals: 0 },
    loss: { label: 'Training Loss', short: 'Loss', unit: '', decimals: 4, higherIsBetter: false },
    eval_loss: { label: 'Eval Loss', short: 'Eval Loss', unit: '', decimals: 4, higherIsBetter: false },
    learning_rate: { label: 'Learning Rate', short: 'LR', unit: '', decimals: 6 },
    grad_norm: { label: 'Gradient Norm', short: 'Grad Norm', unit: '', decimals: 4 },
    parallel_slots: { label: 'Parallel Slots', short: 'Slots', unit: '', decimals: 0 },
    context_length: { label: 'Context Length', short: 'Ctx', unit: 'tok', decimals: 0 },
    kv_cache_quant: { label: 'KV Cache Quant', short: 'KV Quant', unit: '' },
    compile_model: { label: 'Torch Compile', short: 'Compile', unit: '' },
    draft_ai_model_id: { label: 'Speculative Draft Model', short: 'Draft Model', unit: '' },
    draft_max: { label: 'Draft Tokens', short: 'Draft Max', unit: '' },
    compression_ratio: { label: 'Compression Ratio', short: 'Ratio', unit: '×', decimals: 2 },
    output_mb: { label: 'Output Size', short: 'Size', unit: 'MB', decimals: 1 },
};

const ACRONYMS = new Set([
    'gpu', 'vram', 'cpu', 'ram', 'ttft', 'itl', 'tp', 'pp', 'ddp', 'id', 'ip',
    'ms', 'mb', 'gb', 'lr', 'ai', 'llm', 'gguf', 'kv', 'cuda', 'p50', 'p95', 'p99',
]);

/** Convert any raw snake_case / kebab-case key into a clean Title Case label without underscores. */
export function humanizeKey(key) {
    if (!key) return '';
    if (METRIC_META[key]?.label) return METRIC_META[key].label;
    return String(key)
        .replace(/[_-]+/g, ' ')
        .trim()
        .split(/\s+/)
        .map((word) => {
            const lower = word.toLowerCase();
            if (ACRONYMS.has(lower)) return lower.startsWith('p') && lower.length === 3 ? lower : lower.toUpperCase();
            return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
}

export function metricLabel(name) {
    return METRIC_META[name]?.label || humanizeKey(name);
}

export function metricUnit(name) {
    return METRIC_META[name]?.unit || '';
}

export function formatMetricValue(name, rawValue, { compact = false } = {}) {
    if (rawValue == null || Number.isNaN(Number(rawValue))) return '-';
    const meta = METRIC_META[name] || {};
    const value = Number(rawValue) * (meta.scale || 1);
    const unit = meta.unit || '';

    if (unit === 'ms') {
        if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(2)} s`;
        return `${value.toFixed(Math.abs(value) >= 100 ? 0 : 1)} ms`;
    }
    if (unit === 'MB' && Math.abs(value) >= 1024 && !compact) {
        return `${(value / 1024).toFixed(2)} GB (${Math.round(value)} MB)`;
    }
    if (unit === '%') return `${value.toFixed(meta.decimals ?? 1)}%`;

    let numStr;
    if (Math.abs(value) >= 100000 || (value !== 0 && Math.abs(value) < 0.0005)) {
        numStr = value.toExponential(2);
    } else if (meta.decimals != null) {
        numStr = Number(value.toFixed(meta.decimals)).toLocaleString(undefined, { maximumFractionDigits: meta.decimals });
    } else {
        numStr = Number(value.toFixed(3)).toLocaleString(undefined, { maximumFractionDigits: 3 });
    }
    return unit ? `${numStr} ${unit}` : numStr;
}

/**
 * Derive clean Node + GPU Card hardware grouping for an ExperimentRun.
 * Uses exact backend `params.node_gpus` / `params.executor_nodes` when recorded, with clean
 * fallbacks for older runs so every test is grouped meaningfully.
 */
export function describeRunHardware(run) {
    const p = run?.params || {};
    if (Array.isArray(p.node_gpus) && p.node_gpus.length) {
        const nodeGpus = p.node_gpus.map((entry) => ({
            node: entry.node,
            gpu: entry.gpu,
            poolId: entry.pool_id ?? null,
            poolName: entry.pool_name || null,
        }));
        const nodes = nodeGpus.map((entry) => entry.node).filter(Boolean);
        const gpus = [...new Set(nodeGpus.map((entry) => entry.gpu).filter(Boolean))];
        const computePools = Array.isArray(p.compute_pools)
            ? p.compute_pools.filter(Boolean)
            : [...new Set(nodeGpus.map((entry) => entry.poolName).filter(Boolean))];
        const hasUnpooled = nodeGpus.some((entry) => !entry.poolName);
        const isMultiHost = nodeGpus.length > 1;
        const isCrossPool =
            Boolean(p.is_cross_pool) ||
            computePools.length > 1 ||
            (computePools.length === 1 && hasUnpooled && isMultiHost);
        const key =
            p.hardware_group ||
            `${isCrossPool ? 'cross' : computePools[0] || 'unpooled'}|${nodeGpus.map((e) => `${e.node}|${e.gpu}`).join('+')}`;
        return {
            key,
            nodes,
            gpus,
            nodeGpus,
            computePools,
            isCrossPool,
            isMultiHost,
            label: p.hardware_group || nodeGpus.map((e) => `${e.node} (${e.gpu})`).join(' + '),
        };
    }
    if (Array.isArray(p.executor_nodes) && p.executor_nodes.length) {
        const gpus = Array.isArray(p.gpu_cards) && p.gpu_cards.length ? p.gpu_cards : ['GPU'];
        const computePools = Array.isArray(p.compute_pools) ? p.compute_pools.filter(Boolean) : [];
        const isCrossPool = Boolean(p.is_cross_pool) || computePools.length > 1;
        const label = p.hardware_group || `${p.executor_nodes.join(' + ')} · ${gpus.join(' + ')}`;
        return {
            key: label,
            nodes: p.executor_nodes,
            gpus,
            nodeGpus: p.executor_nodes.map((node, idx) => ({
                node,
                gpu: gpus[idx] || gpus[0] || 'GPU',
                poolName: computePools.length === 1 ? computePools[0] : null,
            })),
            computePools,
            isCrossPool,
            isMultiHost: p.executor_nodes.length > 1,
            label,
        };
    }
    // Clean fallback for historical runs recorded before hardware capture
    const name = String(run?.name || '').toLowerCase();
    const sharding = String(p.sharding_strategy || 'none').toLowerCase();
    const nodeCount = Number(p.nodes || 1);
    if (sharding === 'pipeline' || sharding === 'tensor' || name.includes('2host') || name.includes('2replicas') || nodeCount > 1) {
        const modeLabel =
            sharding === 'pipeline'
                ? 'Pipeline Parallelism'
                : sharding === 'tensor'
                  ? 'Tensor Parallelism'
                  : 'Multi-Replica Cluster';
        return {
            key: `multi-node|${modeLabel}`,
            nodes: ['Multi-Node Cluster (2 hosts)'],
            gpus: [modeLabel],
            nodeGpus: [],
            computePools: [],
            isCrossPool: false,
            isMultiHost: true,
            label: `Multi-Node Cluster · ${modeLabel}`,
        };
    }
    if (name.includes('rtxa2000') || name.includes('a2000')) {
        return {
            key: 'single|rtx-a2000',
            nodes: ['windows-desktop-001'],
            gpus: ['NVIDIA RTX A2000 6GB'],
            nodeGpus: [{ node: 'windows-desktop-001', gpu: 'NVIDIA RTX A2000 6GB', poolName: null }],
            computePools: [],
            isCrossPool: false,
            isMultiHost: false,
            label: 'windows-desktop-001 · NVIDIA RTX A2000 6GB',
        };
    }
    if (name.includes('gtx960m') || name.includes('960m')) {
        return {
            key: 'single|gtx-960m',
            nodes: ['windows-desktop-000'],
            gpus: ['NVIDIA GeForce GTX 960M 4GB'],
            nodeGpus: [{ node: 'windows-desktop-000', gpu: 'NVIDIA GeForce GTX 960M 4GB', poolName: null }],
            computePools: [],
            isCrossPool: false,
            isMultiHost: false,
            label: 'windows-desktop-000 · NVIDIA GeForce GTX 960M 4GB',
        };
    }
    return {
        key: 'unassigned|default',
        nodes: ['Unassigned Node'],
        gpus: [p.device || 'Default Compute'],
        nodeGpus: [],
        computePools: [],
        isCrossPool: false,
        isMultiHost: false,
        label: `Unassigned Node · ${p.device || 'Default Compute'}`,
    };
}
