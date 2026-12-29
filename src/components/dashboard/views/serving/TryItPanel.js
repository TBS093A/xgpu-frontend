// Model-aware interactive "Try it" playground for Serving endpoints:
//   - Input modes:  Visual (Chat for LLMs, Text for embeddings, Image dropzone for caption/OCR/classification) | JSON
//   - Output modes: Formatted (Markdown, confidence bars, embedding sparkline, media) | JSON
import React, { useEffect, useRef, useState } from 'react';
import { EXAMPLE_INPUTS, apiErrorMessage, endpoints } from '../../../../services';
import { Badge } from '../../../ui';
import { FormattedOutput, TryItResponseCard, extractEmbeddingVector } from './TryItOutput';

const pretty = (value) => JSON.stringify(value, null, 2);

const VISUAL_LABELS = {
    'text-generation': 'Chat',
    embeddings: 'Text & Similarity',
    caption: 'Image Upload',
    ocr: 'Image Upload',
    classification: 'Image Classifier',
    'automatic-speech-recognition': 'Audio Upload',
    transcription: 'Audio Upload',
    'text-to-speech': 'Speech Synthesis',
};

const AUDIO_UPLOAD_TASKS = new Set(['automatic-speech-recognition', 'transcription', 'audio']);
const MAX_AUDIO_BYTES = 3 * 1024 * 1024;

function cosineSimilarity(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return null;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i += 1) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom > 0 ? dot / denom : null;
}

const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // backend MAX_BODY_BYTES is 4 MiB (~3 MiB raw before base64)

function SegmentedToggle({ label, value, options, onChange }) {
    return (
        <div className="try-it-toggle" role="group" aria-label={label}>
            <span className="try-it-toggle__label">{label}</span>
            <div className="try-it-toggle__pills">
                {options.map((opt) => (
                    <button
                        key={opt.id}
                        type="button"
                        className={`try-it-toggle__btn ${value === opt.id ? 'try-it-toggle__btn--active' : ''}`}
                        onClick={() => onChange(opt.id)}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Reusable drag-and-drop / file picker converting an image to raw base64 + live thumbnail preview. */
function ImageDropInput({ imageDataUrl, fileInfo, onSelect, onClear, error }) {
    const [dragging, setDragging] = useState(false);
    const inputRef = useRef(null);

    const handleFile = (file) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            onSelect({ error: 'Please select an image file (PNG, JPEG, WebP).' });
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            onSelect({ error: `Image is too large (${(file.size / 1024 / 1024).toFixed(1)} MiB; max 3 MiB).` });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const comma = dataUrl.indexOf(',');
            const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
            onSelect({
                dataUrl,
                base64,
                fileInfo: `${file.name} (${(file.size / 1024).toFixed(1)} KB)`,
                error: null,
            });
        };
        reader.readAsDataURL(file);
    };

    return (
        <div className="try-it-image">
            <div
                className={`try-it-dropzone ${dragging ? 'try-it-dropzone--drag' : ''}`}
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    handleFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
                }}
            >
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    className="try-it-dropzone__input"
                    onChange={(e) => handleFile(e.target.files?.[0])}
                />
                {imageDataUrl ? (
                    <div className="try-it-dropzone__preview">
                        <img src={imageDataUrl} alt="Selected input" />
                        <div className="try-it-dropzone__meta">
                            <span>{fileInfo}</span>
                            <button
                                type="button"
                                className="update-button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onClear();
                                }}
                            >
                                Clear image
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="try-it-dropzone__empty">
                        <strong>Drop an image here or click to browse</strong>
                        <span>PNG, JPEG or WebP (max 3 MiB) — automatically base64-encoded for the model</span>
                    </div>
                )}
            </div>
            {error && <p className="xg-error">{error}</p>}
        </div>
    );
}

/** Interactive multi-turn Chat UI for text-generation LLMs (supports live SSE streaming + Markdown/JSON view). */
function TextChatPlayground({ endpoint, outputMode }) {
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState('');
    const [systemPrompt, setSystemPrompt] = useState('');
    const [showParams, setShowParams] = useState(false);
    const [streamEnabled, setStreamEnabled] = useState(true);
    const [maxTokens, setMaxTokens] = useState(1024);
    const [temperature, setTemperature] = useState(0.7);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const abortRef = useRef(null);
    const threadRef = useRef(null);

    useEffect(() => {
        if (threadRef.current) {
            threadRef.current.scrollTop = threadRef.current.scrollHeight;
        }
    }, [messages]);

    useEffect(() => () => abortRef.current?.abort(), []);

    const stop = () => {
        abortRef.current?.abort();
        abortRef.current = null;
        setBusy(false);
    };

    const send = async (e) => {
        e?.preventDefault();
        const text = draft.trim();
        if (!text || busy) return;

        setError(null);
        setDraft('');
        const userMsg = { role: 'user', content: text };
        const history = [...messages, userMsg];
        const apiMessages = [
            ...(systemPrompt.trim() ? [{ role: 'system', content: systemPrompt.trim() }] : []),
            ...history
                .filter((m) => !m.error && typeof m.content === 'string' && m.content.trim().length > 0)
                .map(({ role, content }) => ({ role, content })),
        ];

        const assistantIndex = history.length;
        setMessages([...history, { role: 'assistant', content: '', streaming: streamEnabled, meta: null }]);
        setBusy(true);

        const controller = new AbortController();
        abortRef.current = controller;

        try {
            if (streamEnabled) {
                const res = await endpoints.streamChatCompletions(
                    endpoint.id,
                    { messages: apiMessages, max_tokens: Number(maxTokens), temperature: Number(temperature) },
                    {
                        signal: controller.signal,
                        onChunk: (_delta, full) => {
                            setMessages((prev) =>
                                prev.map((m, idx) => (idx === assistantIndex ? { ...m, content: full, streaming: true } : m)),
                            );
                        },
                    },
                );
                setMessages((prev) =>
                    prev.map((m, idx) =>
                        idx === assistantIndex
                            ? {
                                  role: 'assistant',
                                  content: res.output.text,
                                  raw: res,
                                  streaming: false,
                                  meta: {
                                      ttftMs: res.ttftMs,
                                      elapsedMs: res.elapsedMs,
                                      chunks: res.chunks,
                                      revision_id: res.revision_id,
                                      finish_reason: res.finish_reason,
                                      usage: res.usage || res.output?.usage || null,
                                      timings: res.timings || res.output?.timings || null,
                                  },
                              }
                            : m,
                    ),
                );
            } else {
                const startedAt = performance.now();
                const res = await endpoints.chatCompletions(endpoint.id, {
                    messages: apiMessages,
                    max_tokens: Number(maxTokens),
                    temperature: Number(temperature),
                });
                const content = res?.choices?.[0]?.message?.content ?? '';
                const elapsedMs = Math.round(performance.now() - startedAt);
                setMessages((prev) =>
                    prev.map((m, idx) =>
                        idx === assistantIndex
                            ? {
                                  role: 'assistant',
                                  content,
                                  raw: res,
                                  streaming: false,
                                  meta: {
                                      elapsedMs,
                                      revision_id: res.revision_id,
                                      usage: res.usage || null,
                                      timings: res.timings || null,
                                      ttftMs: res.timings?.ttft_ms ?? null,
                                  },
                              }
                            : m,
                    ),
                );
            }
        } catch (err) {
            if (err?.name === 'AbortError') {
                setMessages((prev) =>
                    prev.map((m, idx) => (idx === assistantIndex ? { ...m, streaming: false } : m)),
                );
            } else {
                const msg = apiErrorMessage(err);
                setError(msg);
                setMessages((prev) =>
                    prev.map((m, idx) =>
                        idx === assistantIndex ? { ...m, streaming: false, error: msg } : m,
                    ),
                );
            }
        } finally {
            abortRef.current = null;
            setBusy(false);
        }
    };

    const onKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
        }
    };

    return (
        <div className="try-it-chat">
            <div className="try-it-chat__toolbar">
                <label className="try-it-check">
                    <input type="checkbox" checked={streamEnabled} onChange={(e) => setStreamEnabled(e.target.checked)} />
                    Live SSE streaming
                </label>
                <div className="try-it-chat__actions">
                    <button type="button" className="update-button" onClick={() => setShowParams((v) => !v)}>
                        {showParams ? 'Hide parameters' : 'Parameters'}
                    </button>
                    {messages.length > 0 && (
                        <button
                            type="button"
                            className="update-button"
                            disabled={busy}
                            onClick={() => {
                                setMessages([]);
                                setError(null);
                            }}
                        >
                            Clear chat
                        </button>
                    )}
                </div>
            </div>

            {showParams && (
                <div className="try-it-params">
                    <div className="try-it-params__row">
                        <label>
                            <span>Max tokens</span>
                            <input
                                type="number"
                                className="xg-input"
                                min={1}
                                max={8192}
                                value={maxTokens}
                                onChange={(e) => setMaxTokens(e.target.value)}
                            />
                        </label>
                        <label>
                            <span>Temperature ({temperature})</span>
                            <input
                                type="range"
                                min={0}
                                max={2}
                                step={0.1}
                                value={temperature}
                                onChange={(e) => setTemperature(Number(e.target.value))}
                            />
                        </label>
                    </div>
                    <label className="try-it-params__system">
                        <span>System prompt (optional)</span>
                        <input
                            type="text"
                            className="xg-input"
                            placeholder="e.g. Answer concisely in Markdown."
                            value={systemPrompt}
                            onChange={(e) => setSystemPrompt(e.target.value)}
                        />
                    </label>
                </div>
            )}

            <div className="try-it-thread" ref={threadRef}>
                {messages.length === 0 ? (
                    <div className="try-it-thread__empty">
                        <p>Start a conversation with <strong>{endpoint.name}</strong>.</p>
                        <div className="try-it-suggestions">
                            {[
                                'Explain GPU tensor cores in 2 bullet points.',
                                'Write a short Python snippet using PyTorch CUDA.',
                                'Compare latency vs throughput in a small Markdown table.',
                            ].map((prompt) => (
                                <button
                                    key={prompt}
                                    type="button"
                                    className="try-it-suggestion"
                                    onClick={() => setDraft(prompt)}
                                >
                                    {prompt}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    messages.map((msg, idx) => (
                        <div key={idx} className={`try-it-msg try-it-msg--${msg.role}`}>
                            <div className="try-it-msg__head">
                                <strong>{msg.role === 'user' ? 'You' : endpoint.name}</strong>
                                {msg.meta && (
                                    <span className="try-it-msg__meta">
                                        {(msg.meta.timings?.decode_tokens_per_second || msg.meta.timings?.tokens_per_second) > 0 && (
                                            <strong style={{ color: '#22c55e', marginRight: 6 }}>
                                                {Number(
                                                    msg.meta.timings.decode_tokens_per_second || msg.meta.timings.tokens_per_second,
                                                ).toFixed(1)}{' '}
                                                tok/s
                                            </strong>
                                        )}
                                        {msg.meta.ttftMs != null && `TTFT ${(msg.meta.ttftMs / 1000).toFixed(2)}s · `}
                                        {msg.meta.usage &&
                                            `${msg.meta.usage.prompt_tokens ?? 0} in / ${msg.meta.usage.completion_tokens ?? 0} out tok · `}
                                        {msg.meta.timings?.peak_vram_mb != null && `${msg.meta.timings.peak_vram_mb} MB VRAM · `}
                                        {msg.meta.elapsedMs != null && `${(msg.meta.elapsedMs / 1000).toFixed(2)}s`}
                                        {msg.meta.chunks ? ` · ${msg.meta.chunks} chunks` : ''}
                                        {msg.meta.finish_reason && msg.meta.finish_reason !== 'stop'
                                            ? ` · stopped: ${msg.meta.finish_reason}`
                                            : ''}
                                    </span>
                                )}
                            </div>
                            {msg.error ? (
                                <pre className="code-block invoke-answer__error">{msg.error}</pre>
                            ) : msg.role === 'user' ? (
                                <div className="try-it-msg__plain">{msg.content}</div>
                            ) : outputMode === 'json' ? (
                                <pre className="code-block">
                                    {pretty(msg.raw || { output: { text: msg.content }, streaming: Boolean(msg.streaming) })}
                                </pre>
                            ) : (
                                <FormattedOutput
                                    task="text-generation"
                                    output={{ text: msg.content }}
                                    streaming={Boolean(msg.streaming)}
                                />
                            )}
                        </div>
                    ))
                )}
            </div>

            {error && <p className="xg-error">{error}</p>}

            <form className="try-it-composer" onSubmit={send}>
                <textarea
                    className="xg-input try-it-composer__input"
                    rows={2}
                    placeholder="Ask anything… (Enter to send, Shift+Enter for new line)"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={onKeyDown}
                    disabled={busy}
                />
                {busy ? (
                    <button type="button" className="delete-button" onClick={stop}>
                        Stop
                    </button>
                ) : (
                    <button type="submit" className="add-button" disabled={!draft.trim()}>
                        Send
                    </button>
                )}
            </form>
        </div>
    );
}

/** Drag-and-drop / file picker converting an audio clip to raw base64 with native <audio> preview. */
function AudioDropInput({ audioDataUrl, fileInfo, onSelect, onClear, error }) {
    const [dragging, setDragging] = useState(false);
    const inputRef = useRef(null);

    const handleFile = (file) => {
        if (!file) return;
        if (!file.type.startsWith('audio/') && !/\.(wav|mp3|ogg|flac|m4a|webm)$/i.test(file.name)) {
            onSelect({ error: 'Please select an audio file (WAV, MP3, OGG, FLAC, M4A).' });
            return;
        }
        if (file.size > MAX_AUDIO_BYTES) {
            onSelect({ error: `Audio file is too large (${(file.size / 1024 / 1024).toFixed(1)} MiB; max 3 MiB).` });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const comma = dataUrl.indexOf(',');
            const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
            onSelect({
                dataUrl,
                base64,
                fileInfo: `${file.name} (${(file.size / 1024).toFixed(1)} KB)`,
                error: null,
            });
        };
        reader.readAsDataURL(file);
    };

    return (
        <div className="try-it-image">
            <div
                className={`try-it-dropzone ${dragging ? 'try-it-dropzone--drag' : ''}`}
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    handleFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
                }}
            >
                <input
                    ref={inputRef}
                    type="file"
                    accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a"
                    className="try-it-dropzone__input"
                    onChange={(e) => handleFile(e.target.files?.[0])}
                />
                {audioDataUrl ? (
                    <div
                        className="try-it-dropzone__preview"
                        onClick={(e) => e.stopPropagation()}
                        style={{ flexDirection: 'column', gap: '0.5rem' }}
                    >
                        <audio controls src={audioDataUrl} style={{ width: '100%' }} />
                        <div className="try-it-dropzone__meta">
                            <span>{fileInfo}</span>
                            <button type="button" className="update-button" onClick={onClear}>
                                Clear audio
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="try-it-dropzone__empty">
                        <strong>Drop an audio file here or click to browse</strong>
                        <span>WAV, MP3, OGG, FLAC or M4A (max 3 MiB) — automatically base64-encoded for Whisper/ASR</span>
                    </div>
                )}
            </div>
            {error && <p className="xg-error">{error}</p>}
        </div>
    );
}

/** Visual form for non-chat tasks: embeddings (text + cosine similarity), audio (ASR/TTS), caption/ocr/classification (image). */
function StructuredTaskPlayground({ endpoint, task, outputMode }) {
    const [text, setText] = useState(EXAMPLE_INPUTS[task]?.text || '');
    const [compareMode, setCompareMode] = useState(false);
    const [compareText, setCompareText] = useState('Parallel multi-GPU inference cluster with fast interconnect');
    const [imageDataUrl, setImageDataUrl] = useState(null);
    const [imageBase64, setImageBase64] = useState('');
    const [audioDataUrl, setAudioDataUrl] = useState(null);
    const [audioBase64, setAudioBase64] = useState('');
    const [fileInfo, setFileInfo] = useState('');
    const [fileError, setFileError] = useState(null);
    const [topK, setTopK] = useState(5);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [answer, setAnswer] = useState(null);

    const needsImage = task === 'caption' || task === 'ocr' || task === 'classification';
    const needsAudio = AUDIO_UPLOAD_TASKS.has(task);
    const canSend = needsImage
        ? Boolean(imageBase64)
        : needsAudio
          ? Boolean(audioBase64)
          : Boolean(text.trim()) && (!compareMode || task !== 'embeddings' || Boolean(compareText.trim()));

    const submit = async (e) => {
        e.preventDefault();
        if (!canSend || busy) return;
        setBusy(true);
        setError(null);
        setAnswer(null);
        const startedAt = performance.now();
        try {
            if (task === 'embeddings' && compareMode) {
                const [resA, resB] = await Promise.all([
                    endpoints.invoke(endpoint.id, { text: text.trim() }, 60),
                    endpoints.invoke(endpoint.id, { text: compareText.trim() }, 60),
                ]);
                const vecA = extractEmbeddingVector(resA?.output);
                const vecB = extractEmbeddingVector(resB?.output);
                const sim = cosineSimilarity(vecA, vecB);
                setAnswer({
                    ...resA,
                    cosineSimilarity: sim,
                    elapsedMs: Math.round(performance.now() - startedAt),
                });
            } else {
                const payload =
                    task === 'embeddings' || task === 'text-to-speech'
                        ? { text: text.trim() }
                        : needsAudio
                          ? { audio_base64: audioBase64 }
                          : task === 'classification'
                            ? { image_base64: imageBase64, top_k: Number(topK) }
                            : { image_base64: imageBase64 };
                const res = await endpoints.invoke(endpoint.id, payload, 60);
                setAnswer({ ...res, elapsedMs: Math.round(performance.now() - startedAt) });
            }
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="try-it-structured">
            <form className="try-it-form" onSubmit={submit}>
                {needsImage ? (
                    <>
                        <ImageDropInput
                            imageDataUrl={imageDataUrl}
                            fileInfo={fileInfo}
                            error={fileError}
                            onSelect={({ dataUrl, base64, fileInfo: info, error: err }) => {
                                if (err) {
                                    setFileError(err);
                                    return;
                                }
                                setFileError(null);
                                setImageDataUrl(dataUrl);
                                setImageBase64(base64);
                                setFileInfo(info);
                            }}
                            onClear={() => {
                                setImageDataUrl(null);
                                setImageBase64('');
                                setFileInfo('');
                                setFileError(null);
                            }}
                        />
                        {task === 'classification' && (
                            <label className="try-it-topk">
                                <span>Top-K labels ({topK})</span>
                                <input
                                    type="range"
                                    min={1}
                                    max={20}
                                    value={topK}
                                    onChange={(e) => setTopK(Number(e.target.value))}
                                />
                            </label>
                        )}
                    </>
                ) : needsAudio ? (
                    <AudioDropInput
                        audioDataUrl={audioDataUrl}
                        fileInfo={fileInfo}
                        error={fileError}
                        onSelect={({ dataUrl, base64, fileInfo: info, error: err }) => {
                            if (err) {
                                setFileError(err);
                                return;
                            }
                            setFileError(null);
                            setAudioDataUrl(dataUrl);
                            setAudioBase64(base64);
                            setFileInfo(info);
                        }}
                        onClear={() => {
                            setAudioDataUrl(null);
                            setAudioBase64('');
                            setFileInfo('');
                            setFileError(null);
                        }}
                    />
                ) : (
                    <>
                        {task === 'embeddings' && (
                            <label className="try-it-check" style={{ marginBottom: '0.4rem' }}>
                                <input
                                    type="checkbox"
                                    checked={compareMode}
                                    onChange={(e) => setCompareMode(e.target.checked)}
                                />
                                Compare two texts (Cosine Similarity)
                            </label>
                        )}
                        <label className="try-it-field">
                            <span>
                                {task === 'text-to-speech'
                                    ? 'SPEECH TEXT'
                                    : compareMode
                                      ? 'TEXT A'
                                      : 'INPUT TEXT'}
                            </span>
                            <textarea
                                className="xg-input"
                                rows={3}
                                placeholder={
                                    task === 'text-to-speech'
                                        ? 'Enter text to synthesize as speech…'
                                        : 'Enter text to compute dense embeddings…'
                                }
                                value={text}
                                onChange={(e) => setText(e.target.value)}
                            />
                        </label>
                        {task === 'embeddings' && compareMode && (
                            <label className="try-it-field" style={{ marginTop: '0.5rem' }}>
                                <span>TEXT B (COMPARE AGAINST TEXT A)</span>
                                <textarea
                                    className="xg-input"
                                    rows={3}
                                    placeholder="Enter second text to measure semantic similarity…"
                                    value={compareText}
                                    onChange={(e) => setCompareText(e.target.value)}
                                />
                            </label>
                        )}
                    </>
                )}

                <div className="try-it-form__actions">
                    <button type="submit" className="add-button" disabled={!canSend || busy}>
                        {busy
                            ? 'Running…'
                            : task === 'embeddings' && compareMode
                              ? 'Compare embeddings'
                              : 'Run inference'}
                    </button>
                </div>
            </form>

            {error && <p className="xg-error">{error}</p>}
            <TryItResponseCard task={task} answer={answer} outputMode={outputMode} />
        </div>
    );
}

/** Raw JSON request builder available for any model/task type. */
function JsonRequestPlayground({ endpoint, task, outputMode }) {
    const defaultText = pretty(EXAMPLE_INPUTS[task] || { prompt: '' });
    const [raw, setRaw] = useState(defaultText);
    const [waitSeconds, setWaitSeconds] = useState(60);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [answer, setAnswer] = useState(null);

    let jsonError = null;
    try {
        JSON.parse(raw);
    } catch (err) {
        jsonError = err.message;
    }

    const send = async (e) => {
        e.preventDefault();
        if (jsonError || busy) return;
        setBusy(true);
        setError(null);
        setAnswer(null);
        const startedAt = performance.now();
        try {
            const res = await endpoints.invoke(endpoint.id, JSON.parse(raw), Number(waitSeconds));
            setAnswer({ ...res, elapsedMs: Math.round(performance.now() - startedAt) });
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="try-it-structured">
            <form className="try-it-form" onSubmit={send}>
                <label className="try-it-field">
                    <span>INPUT PAYLOAD (JSON)</span>
                    <textarea
                        className="xg-input try-it-json-input"
                        rows={6}
                        spellCheck={false}
                        value={raw}
                        onChange={(e) => setRaw(e.target.value)}
                    />
                </label>
                {jsonError && <p className="xg-error">Invalid JSON: {jsonError}</p>}
                <div className="try-it-form__actions">
                    <button type="submit" className="add-button" disabled={Boolean(jsonError) || busy}>
                        {busy ? 'Sending…' : 'Send request'}
                    </button>
                    <button type="button" className="update-button" onClick={() => setRaw(defaultText)}>
                        Reset example
                    </button>
                    <label className="try-it-wait">
                        <span>Wait (s)</span>
                        <input
                            type="number"
                            className="xg-input"
                            min={0}
                            max={120}
                            value={waitSeconds}
                            onChange={(e) => setWaitSeconds(e.target.value)}
                        />
                    </label>
                </div>
            </form>

            {error && <p className="xg-error">{error}</p>}
            <TryItResponseCard task={task} answer={answer} outputMode={outputMode} />
        </div>
    );
}

export function TryItPanel({ endpoint }) {
    const task = endpoint.params?.task || 'text-generation';
    const hasVisual = Boolean(VISUAL_LABELS[task]);
    const [inputMode, setInputMode] = useState(hasVisual ? 'visual' : 'json');
    const [outputMode, setOutputMode] = useState('formatted');

    return (
        <div className="try-it">
            <div className="try-it__bar">
                <div className="try-it__task">
                    <Badge tone="info">{task}</Badge>
                    <span className="xg-help">{endpoint.params?.runtime || 'simple-transformers'}</span>
                </div>
                <div className="try-it__toggles">
                    {hasVisual && (
                        <SegmentedToggle
                            label="Input"
                            value={inputMode}
                            onChange={setInputMode}
                            options={[
                                { id: 'visual', label: VISUAL_LABELS[task] },
                                { id: 'json', label: 'JSON' },
                            ]}
                        />
                    )}
                    <SegmentedToggle
                        label="Output"
                        value={outputMode}
                        onChange={setOutputMode}
                        options={[
                            { id: 'formatted', label: task === 'text-generation' || task === 'caption' || task === 'ocr' ? 'Markdown' : 'Visual' },
                            { id: 'json', label: 'JSON' },
                        ]}
                    />
                </div>
            </div>

            {inputMode === 'json' || !hasVisual ? (
                <JsonRequestPlayground key={`${endpoint.id}-json`} endpoint={endpoint} task={task} outputMode={outputMode} />
            ) : task === 'text-generation' ? (
                <TextChatPlayground key={`${endpoint.id}-chat`} endpoint={endpoint} outputMode={outputMode} />
            ) : (
                <StructuredTaskPlayground key={`${endpoint.id}-${task}`} endpoint={endpoint} task={task} outputMode={outputMode} />
            )}
        </div>
    );
}

export default TryItPanel;
