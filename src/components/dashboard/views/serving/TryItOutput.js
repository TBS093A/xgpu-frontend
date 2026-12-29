// Task-aware output renderer for Serving "Try it": Formatted (Markdown / visual widgets) or Raw JSON.
import React, { useState } from 'react';
import { Badge } from '../../../ui';
import { MarkdownView } from '../../../ui/MarkdownView';

const pretty = (value) => JSON.stringify(value, null, 2);

function CopyButton({ text, label = 'Copy' }) {
    const [copied, setCopied] = useState(false);
    const onCopy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // clipboard unavailable
        }
    };
    return (
        <button type="button" className="try-it__copy" onClick={onCopy}>
            {copied ? 'Copied' : label}
        </button>
    );
}

/** Visual confidence bars for image/text classification responses: `{ labels: [{ label, score }] }`. */
function ClassificationOutput({ labels }) {
    const sorted = [...labels].sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
    return (
        <div className="try-it-bars">
            {sorted.map((item, idx) => {
                const score = Math.max(0, Math.min(1, Number(item.score || 0)));
                const pct = (score * 100).toFixed(1);
                return (
                    <div key={`${item.label}-${idx}`} className="try-it-bars__row">
                        <div className="try-it-bars__head">
                            <strong>{item.label}</strong>
                            <span>{pct}%</span>
                        </div>
                        <div className="xg-meter" aria-hidden="true">
                            <div className="xg-meter__fill" style={{ width: `${pct}%` }} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

/** Extract first dense numeric vector from `{ embedding }`, `{ embeddings }`, or OpenAI `{ data: [{ embedding }] }`. */
export function extractEmbeddingVector(output) {
    if (!output || typeof output !== 'object') return null;
    if (Array.isArray(output.embedding) && output.embedding.length && output.embedding.every((v) => typeof v === 'number')) {
        return output.embedding;
    }
    if (Array.isArray(output.embeddings) && Array.isArray(output.embeddings[0])) {
        return output.embeddings[0];
    }
    if (Array.isArray(output.data) && Array.isArray(output.data[0]?.embedding)) {
        return output.data[0].embedding;
    }
    return null;
}

/** Compact vector diagnostics + sparkline (+ optional cosine similarity) for embedding responses. */
function EmbeddingOutput({ vector, similarity = null }) {
    const dims = vector.length;
    const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
    const min = dims ? Math.min(...vector) : 0;
    const max = dims ? Math.max(...vector) : 0;
    const sample = vector.slice(0, 48);
    const span = Math.max(Math.abs(min), Math.abs(max), 1e-6);
    const simPct = similarity != null ? Math.max(0, Math.min(100, ((similarity + 1) / 2) * 100)) : null;

    return (
        <div className="try-it-embed">
            {similarity != null && (
                <div
                    className="try-it-bars__row"
                    style={{
                        marginBottom: '0.65rem',
                        padding: '0.5rem 0.65rem',
                        borderRadius: 6,
                        background: 'rgba(56,189,248,0.08)',
                        border: '1px solid rgba(56,189,248,0.22)',
                    }}
                >
                    <div className="try-it-bars__head">
                        <strong>Cosine similarity (Text A ↔ Text B)</strong>
                        <span>
                            <strong>{similarity.toFixed(4)}</strong> ({(similarity * 100).toFixed(1)}%)
                        </span>
                    </div>
                    <div className="xg-meter" aria-hidden="true">
                        <div className="xg-meter__fill" style={{ width: `${simPct.toFixed(1)}%` }} />
                    </div>
                </div>
            )}
            <div className="try-it-embed__stats">
                <span>
                    Dimensions: <strong>{dims}</strong>
                </span>
                <span>
                    L2 norm: <strong>{norm.toFixed(4)}</strong>
                </span>
                <span>
                    Range: <strong>[{min.toFixed(4)}, {max.toFixed(4)}]</strong>
                </span>
                <CopyButton text={JSON.stringify(vector)} label="Copy vector" />
            </div>
            <div className="try-it-embed__spark" aria-label="Embedding vector preview">
                {sample.map((val, idx) => {
                    const heightPct = Math.max(8, Math.round((Math.abs(val) / span) * 100));
                    return (
                        <span
                            key={idx}
                            className={`try-it-embed__bar ${val < 0 ? 'try-it-embed__bar--neg' : ''}`}
                            style={{ height: `${heightPct}%` }}
                            title={`[${idx}] = ${val}`}
                        />
                    );
                })}
            </div>
            <pre className="code-block">
                [{vector.slice(0, 12).map((v) => Number(v).toFixed(6)).join(', ')}
                {dims > 12 ? `, … (+${dims - 12} more)` : ''}]
            </pre>
        </div>
    );
}

/** Image / audio output helper for multimodal endpoints that return base64 or URL media. */
function MediaOutput({ output }) {
    const images = Array.isArray(output.images)
        ? output.images
        : output.image_base64
          ? [output.image_base64]
          : [];
    const audioRaw = output.audio_base64 || output.audio_url || null;
    const audioMime = output.audio_mime || output.mime_type || 'audio/wav';
    const audioSrc = audioRaw
        ? String(audioRaw).startsWith('data:') || String(audioRaw).startsWith('http')
            ? audioRaw
            : `data:${audioMime};base64,${audioRaw}`
        : null;
    const transcript = output.text || output.transcript || output.transcription || null;

    return (
        <div className="try-it-media">
            {images.map((b64, idx) => {
                const src = String(b64).startsWith('data:') ? b64 : `data:image/png;base64,${b64}`;
                return <img key={idx} src={src} alt={`Generated output ${idx + 1}`} className="try-it-media__img" />;
            })}
            {audioSrc && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <audio controls src={audioSrc} className="try-it-media__audio" />
                    <a href={audioSrc} download="xgpu-audio-output.wav" className="try-it__copy">
                        Download audio
                    </a>
                </div>
            )}
            {transcript && <MarkdownView text={String(transcript)} />}
        </div>
    );
}

/** Auto-selects the cleanest visual/Markdown renderer based on task & output shape. */
export function FormattedOutput({ task, output, streaming = false, similarity = null }) {
    if (output == null && !streaming) return <p className="xg-help">No output payload yet.</p>;
    if (typeof output === 'string') return <MarkdownView text={output} streaming={streaming} />;
    if (typeof output !== 'object') return <MarkdownView text={String(output)} streaming={streaming} />;

    if (Array.isArray(output.labels)) {
        return <ClassificationOutput labels={output.labels} />;
    }
    const vector = extractEmbeddingVector(output);
    if (vector) {
        return <EmbeddingOutput vector={vector} similarity={similarity} />;
    }
    if (output.image_base64 || Array.isArray(output.images) || output.audio_base64 || output.audio_url) {
        return <MediaOutput output={output} />;
    }
    if (typeof output.transcript === 'string' || typeof output.transcription === 'string') {
        return <MarkdownView text={String(output.transcript || output.transcription)} />;
    }
    if (typeof output.text === 'string' || streaming) {
        return <MarkdownView text={String(output.text || '')} streaming={streaming} />;
    }
    if (task === 'caption' || task === 'ocr') {
        const text = output.caption || output.ocr_text || pretty(output);
        return <MarkdownView text={String(text)} />;
    }
    return <pre className="code-block">{pretty(output)}</pre>;
}

/** Full response card with metadata, status badge, Formatted/JSON output, and copy action. */
export function TryItResponseCard({ task, answer, outputMode, streaming = false }) {
    if (!answer && !streaming) return null;
    const status = answer?.status || (streaming ? 'STREAMING' : 'DONE');
    const tone =
        status === 'DONE'
            ? 'success'
            : status === 'FAILED'
              ? 'danger'
              : status === 'STREAMING'
                ? 'info'
                : 'warning';
    const rawJson = pretty(answer?.error ? { error: answer.error, status } : answer?.output ?? answer);
    const copyPayload =
        outputMode === 'formatted' && typeof answer?.output?.text === 'string' ? answer.output.text : rawJson;
    const timings = answer?.timings || answer?.output?.timings || null;
    const usage = answer?.usage || answer?.output?.usage || null;
    const tokPerSec = timings?.decode_tokens_per_second ?? timings?.tokens_per_second;
    const ttftMs = timings?.ttft_ms ?? answer?.ttftMs;

    return (
        <div className="invoke-answer">
            <div className="invoke-answer__meta">
                <div className="invoke-answer__meta-left">
                    <Badge tone={tone}>{status}</Badge>
                    {tokPerSec > 0 && <Badge tone="info">{Number(tokPerSec).toFixed(1)} tok/s</Badge>}
                    {answer?.id && <span>Request {answer.id.slice(0, 8)}</span>}
                    {answer?.revision_id && <span>rev {answer.revision_id}</span>}
                    {ttftMs != null && <span>TTFT {(ttftMs / 1000).toFixed(2)}s</span>}
                    {timings?.inter_token_latency_ms != null && <span>ITL {Number(timings.inter_token_latency_ms).toFixed(1)}ms</span>}
                    {usage && (
                        <span>
                            {usage.prompt_tokens ?? 0} in / {usage.completion_tokens ?? 0} out tok
                        </span>
                    )}
                    {timings?.peak_vram_mb != null && <span>{timings.peak_vram_mb} MB VRAM</span>}
                    {answer?.elapsedMs != null && <span>{(answer.elapsedMs / 1000).toFixed(2)}s</span>}
                    {answer?.chunks > 0 && <span>{answer.chunks} chunks</span>}
                </div>
                {!streaming && <CopyButton text={copyPayload} label={outputMode === 'json' ? 'Copy JSON' : 'Copy'} />}
            </div>

            {answer?.error ? (
                <pre className="code-block invoke-answer__error">{answer.error}</pre>
            ) : outputMode === 'json' ? (
                <pre className="code-block">{rawJson}</pre>
            ) : (
                <div className="try-it-formatted">
                    <FormattedOutput
                        task={task}
                        output={answer?.output}
                        streaming={streaming}
                        similarity={answer?.cosineSimilarity ?? null}
                    />
                </div>
            )}
        </div>
    );
}

export default TryItResponseCard;
