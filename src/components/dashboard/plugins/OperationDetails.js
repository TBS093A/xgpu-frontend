// One plugin operation record: status, its steps and rich formatted output (with Raw JSON toggle).
import React, { useState } from 'react';
import { formatAgo } from '../../../utils/format';
import { Badge, DetailRows, Message, StatusText } from '../../ui';

const humanize = (key) => String(key).replace(/[_.]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function DiffBlock({ diff }) {
    if (!diff) return <p className="xg-help">No file changes recorded yet.</p>;
    return (
        <pre className="code-block plugin-diff">
            {String(diff)
                .split('\n')
                .map((line, idx) => {
                    const cls = line.startsWith('+') && !line.startsWith('+++')
                        ? 'is-add'
                        : line.startsWith('-') && !line.startsWith('---')
                          ? 'is-del'
                          : line.startsWith('@@')
                            ? 'is-hunk'
                            : '';
                    return (
                        <div key={idx} className={`plugin-diff__line ${cls}`}>
                            {line || ' '}
                        </div>
                    );
                })}
        </pre>
    );
}

function TasksOutput({ output }) {
    const tasks = output.tasks || [];
    const ws = output.workspace || null;
    return (
        <div className="plugin-rich">
            <div className="plugin-rich__kpis">
                {output.status && <StatusText status={output.status} />}
                {output.team && <Badge tone="info">{String(output.team).toUpperCase()}</Badge>}
                {output.model && <Badge>{output.model}</Badge>}
                {output.tokens_used !== undefined && <Badge>{Number(output.tokens_used).toLocaleString()} tok</Badge>}
                {output.total_tokens !== undefined && <Badge>{Number(output.total_tokens).toLocaleString()} tok</Badge>}
                {(output.cost_usd !== undefined || output.total_cost_usd !== undefined) && (
                    <Badge tone="warning">${Number(output.cost_usd ?? output.total_cost_usd ?? 0).toFixed(4)}</Badge>
                )}
                {ws?.scion_branch && <Badge tone="success">{ws.scion_branch}</Badge>}
                {ws?.rag_chunks !== undefined && <Badge>RAG: {ws.rag_chunks} chunks</Badge>}
            </div>
            {(output.final_summary || output.summary) && (
                <div className="plugin-rich__summary">
                    <strong>Summary</strong>
                    <pre className="plugin-rich__text">{output.final_summary || output.summary}</pre>
                </div>
            )}
            <div className="plugin-rich__tasks">
                {tasks.map((task, idx) => (
                    <div key={task.task_id || idx} className="plugin-rich__task">
                        <div className="plugin-rich__task-head">
                            <strong>{task.role || task.agent_role || `Agent ${idx + 1}`}</strong>
                            {task.assigned_host && <code>{task.assigned_host}</code>}
                            {task.target_url && <code>{task.target_url}</code>}
                            {task.status && <StatusText status={task.status} />}
                            {task.tokens_used !== undefined && <span className="xg-help">{task.tokens_used} tok</span>}
                        </div>
                        {Array.isArray(task.rag_sources) && task.rag_sources.length > 0 && (
                            <div className="plugin-rich__sources">
                                {task.rag_sources.map((src, sIdx) => (
                                    <Badge key={sIdx} tone="info">
                                        {src.kb_id ? `${src.kb_id}: ` : ''}
                                        {src.title} ({src.score})
                                    </Badge>
                                ))}
                            </div>
                        )}
                        {task.output_text && <pre className="plugin-rich__text">{task.output_text}</pre>}
                    </div>
                ))}
            </div>
        </div>
    );
}

function RagHitsOutput({ output }) {
    const hits = output.hits || [];
    return (
        <div className="plugin-rich">
            <div className="plugin-rich__kpis">
                {output.kb_id && <Badge tone="info">{output.kb_id}</Badge>}
                <Badge>{hits.length} match(es)</Badge>
            </div>
            {hits.length === 0 ? (
                <p className="xg-help">No matching chunks found.</p>
            ) : (
                <div className="plugin-rich__tasks">
                    {hits.map((hit, idx) => (
                        <div key={hit.chunk_id || idx} className="plugin-rich__task">
                            <div className="plugin-rich__task-head">
                                <strong>{hit.title || hit.doc_id || `Hit #${idx + 1}`}</strong>
                                {hit.kb_id && <Badge>{hit.kb_id}</Badge>}
                                {hit.score !== undefined && <Badge tone="success">score {hit.score}</Badge>}
                            </div>
                            <pre className="plugin-rich__text">{hit.text || hit.content}</pre>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function PatchOutput({ output }) {
    return (
        <div className="plugin-rich">
            <div className="plugin-rich__kpis">
                {output.branch && <Badge tone="info">{output.branch}</Badge>}
                {output.file_path && <Badge>{output.file_path}</Badge>}
                {output.status && <StatusText status={output.status} />}
                {output.verified_fixed !== undefined && (
                    <Badge tone={output.verified_fixed ? 'success' : 'warning'}>{output.verified_fixed ? 'Verified Fixed' : 'Needs Review'}</Badge>
                )}
            </div>
            <DiffBlock diff={output.unified_diff} />
            {Array.isArray(output.changesets) && output.changesets.length > 0 && (
                <DetailRows
                    rows={output.changesets.map((cs) => [
                        `${cs.changeset_id} (${cs.agent_role})`,
                        `${cs.summary} · ${(cs.files || []).join(', ')}`,
                    ])}
                />
            )}
            {output.regression_test && (
                <>
                    <h4>Generated Regression Test</h4>
                    <pre className="code-block plugin-output">{output.regression_test}</pre>
                </>
            )}
        </div>
    );
}

function StructuredSummary({ output }) {
    if (Array.isArray(output.tasks)) return <TasksOutput output={output} />;
    if (Array.isArray(output.hits)) return <RagHitsOutput output={output} />;
    if (typeof output.unified_diff === 'string') return <PatchOutput output={output} />;
    if (typeof output === 'object' && !Array.isArray(output)) {
        const scalars = Object.entries(output).filter(([, v]) => v === null || typeof v !== 'object');
        if (scalars.length > 0 && scalars.length === Object.keys(output).length) {
            return (
                <DetailRows
                    rows={scalars.map(([k, v]) => [
                        humanize(k),
                        typeof v === 'boolean' ? <Badge tone={v ? 'success' : 'neutral'}>{v ? 'yes' : 'no'}</Badge> : String(v ?? '-'),
                    ])}
                />
            );
        }
    }
    return null;
}

export function OperationOutput({ output }) {
    const [showRaw, setShowRaw] = useState(false);
    if (output == null) return null;
    const rich = StructuredSummary({ output });
    if (!rich) return <pre className="code-block plugin-output">{JSON.stringify(output, null, 2)}</pre>;
    return (
        <div className="plugin-output-wrap">
            <div className="plugin-output-wrap__bar">
                <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={() => setShowRaw((v) => !v)}>
                    <i className={`fas ${showRaw ? 'fa-table-list' : 'fa-code'}`} aria-hidden="true" /> {showRaw ? 'Formatted view' : 'Raw JSON'}
                </button>
            </div>
            {showRaw ? <pre className="code-block plugin-output">{JSON.stringify(output, null, 2)}</pre> : rich}
        </div>
    );
}

export function OperationDetails({ operation }) {
    return (
        <>
            <h2>{operation.operation_name}</h2>
            <DetailRows
                rows={[
                    ['Status', <StatusText status={operation.status} />],
                    ['Operation ID', <code>{operation.id}</code>],
                    ['Plugin', operation.plugin_id],
                    ['Mode', operation.mode],
                    ['By', `${operation.actor_type}:${operation.actor_id}`],
                    ['Started', formatAgo(operation.created_at)],
                    ['Project', operation.project_id ? `#${operation.project_id}` : undefined],
                    ['Cancel semantics', operation.cancel_semantics],
                    ['Correlation ID', operation.correlation_id || undefined],
                    [
                        'Logs',
                        operation.logs_url ? (
                            <a href={operation.logs_url} target="_blank" rel="noreferrer">
                                open
                            </a>
                        ) : undefined,
                    ],
                ]}
            />
            {operation.error && <Message type="error">{operation.error}</Message>}
            {(operation.steps || []).length > 0 && (
                <>
                    <h3>Steps</h3>
                    <ol className="operation-steps">
                        {operation.steps.map((step, index) => (
                            <li key={index} className={`operation-steps__step is-${String(step.status || '').toLowerCase()}`}>
                                <strong>{step.name || step.step}</strong> <StatusText status={step.status} />
                                {step.detail && <span className="xg-help"> {step.detail}</span>}
                            </li>
                        ))}
                    </ol>
                </>
            )}
            {operation.output_payload && (
                <>
                    <h3>Output</h3>
                    <OperationOutput output={operation.output_payload} />
                </>
            )}
        </>
    );
}

export default OperationDetails;
