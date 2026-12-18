// Lightweight, XSS-safe Markdown renderer producing pure React elements (no dangerouslySetInnerHTML).
// Supports fenced code blocks (with Copy button), headings, lists, tables, blockquotes, hr and inline formatting.
import React, { useState } from 'react';

const SAFE_URL_RE = /^https?:\/\//i;

function CopyCodeButton({ code }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // clipboard unavailable
        }
    };
    return (
        <button type="button" className="md-code__copy" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
        </button>
    );
}

/** Parse inline Markdown tokens (**bold**, *italic*, ~~strike~~, `code`, [label](https://...)). */
function renderInline(text, keyPrefix = 'in') {
    const nodes = [];
    const pattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*|\[[^\]]+\]\(([^)\s]+)\))/g;
    let lastIndex = 0;
    let match;
    let idx = 0;

    while ((match = pattern.exec(text)) !== null) {
        if (match.index > lastIndex) {
            nodes.push(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        const key = `${keyPrefix}-${idx++}`;
        if (token.startsWith('`')) {
            nodes.push(
                <code key={key} className="md-inline-code">
                    {token.slice(1, -1)}
                </code>,
            );
        } else if (token.startsWith('**') || token.startsWith('__')) {
            nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>);
        } else if (token.startsWith('~~')) {
            nodes.push(<del key={key}>{renderInline(token.slice(2, -2), key)}</del>);
        } else if (token.startsWith('*')) {
            nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
        } else if (token.startsWith('[')) {
            const close = token.indexOf('](');
            const label = token.slice(1, close);
            const href = token.slice(close + 2, -1);
            if (SAFE_URL_RE.test(href)) {
                nodes.push(
                    <a key={key} href={href} target="_blank" rel="noopener noreferrer">
                        {label}
                    </a>,
                );
            } else {
                nodes.push(label);
            }
        }
        lastIndex = pattern.lastIndex;
    }
    if (lastIndex < text.length) {
        nodes.push(text.slice(lastIndex));
    }
    return nodes.length ? nodes : text;
}

const isTableRow = (line) => /^\s*\|.+\|\s*$/.test(line);
const isTableSeparator = (line) => /^\s*\|[\s:|-]+\|\s*$/.test(line);
const splitTableRow = (line) =>
    line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());

/** Split Markdown text into structured blocks (fences, headings, tables, lists, quotes, paragraphs). */
function parseBlocks(source) {
    const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) {
            i += 1;
            continue;
        }

        // Fenced code block
        const fence = trimmed.match(/^```([A-Za-z0-9_+-]*)/);
        if (fence) {
            const lang = fence[1] || '';
            const codeLines = [];
            i += 1;
            while (i < lines.length && !lines[i].trim().startsWith('```')) {
                codeLines.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) i += 1;
            blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
            continue;
        }

        // Horizontal rule
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
            blocks.push({ type: 'hr' });
            i += 1;
            continue;
        }

        // Heading (# .. ####)
        const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
            i += 1;
            continue;
        }

        // Table
        if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const headers = splitTableRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && isTableRow(lines[i])) {
                rows.push(splitTableRow(lines[i]));
                i += 1;
            }
            blocks.push({ type: 'table', headers, rows });
            continue;
        }

        // Blockquote
        if (trimmed.startsWith('>')) {
            const quoteLines = [];
            while (i < lines.length && lines[i].trim().startsWith('>')) {
                quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
                i += 1;
            }
            blocks.push({ type: 'quote', text: quoteLines.join('\n') });
            continue;
        }

        // Unordered list
        if (/^[-*+]\s+/.test(trimmed)) {
            const items = [];
            while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
                items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
                i += 1;
            }
            blocks.push({ type: 'ul', items });
            continue;
        }

        // Ordered list
        if (/^\d+\.\s+/.test(trimmed)) {
            const items = [];
            while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
                items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
                i += 1;
            }
            blocks.push({ type: 'ol', items });
            continue;
        }

        // Paragraph (accumulates consecutive plain lines)
        const paraLines = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !lines[i].trim().startsWith('```') &&
            !/^#{1,4}\s+/.test(lines[i].trim()) &&
            !/^[-*+]\s+/.test(lines[i].trim()) &&
            !/^\d+\.\s+/.test(lines[i].trim()) &&
            !lines[i].trim().startsWith('>') &&
            !(isTableRow(lines[i]) && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
            paraLines.push(lines[i]);
            i += 1;
        }
        blocks.push({ type: 'p', lines: paraLines });
    }
    return blocks;
}

export function MarkdownView({ text, streaming = false }) {
    const blocks = parseBlocks(text);
    if (!blocks.length && !streaming) {
        return <p className="xg-help">Empty output.</p>;
    }
    return (
        <div className="md-view">
            {blocks.map((block, idx) => {
                const key = `b-${idx}`;
                if (block.type === 'code') {
                    return (
                        <div key={key} className="md-code">
                            <div className="md-code__head">
                                <span>{block.lang || 'text'}</span>
                                <CopyCodeButton code={block.content} />
                            </div>
                            <pre className="md-code__pre">
                                <code>{block.content}</code>
                            </pre>
                        </div>
                    );
                }
                if (block.type === 'hr') return <hr key={key} className="md-hr" />;
                if (block.type === 'heading') {
                    const Tag = `h${Math.min(block.level + 2, 6)}`;
                    return (
                        <Tag key={key} className={`md-h md-h--${block.level}`}>
                            {renderInline(block.text, key)}
                        </Tag>
                    );
                }
                if (block.type === 'quote') {
                    return (
                        <blockquote key={key} className="md-quote">
                            {renderInline(block.text, key)}
                        </blockquote>
                    );
                }
                if (block.type === 'ul' || block.type === 'ol') {
                    const ListTag = block.type;
                    return (
                        <ListTag key={key} className="md-list">
                            {block.items.map((item, j) => (
                                <li key={`${key}-${j}`}>{renderInline(item, `${key}-${j}`)}</li>
                            ))}
                        </ListTag>
                    );
                }
                if (block.type === 'table') {
                    return (
                        <div key={key} className="table-scroll">
                            <table className="data-table md-table">
                                <thead>
                                    <tr>
                                        {block.headers.map((head, hIdx) => (
                                            <th key={`${key}-h-${hIdx}`}>{renderInline(head, `${key}-h-${hIdx}`)}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {block.rows.map((row, rIdx) => (
                                        <tr key={`${key}-r-${rIdx}`}>
                                            {row.map((cell, cIdx) => (
                                                <td key={`${key}-c-${rIdx}-${cIdx}`}>{renderInline(cell, `${key}-c-${rIdx}-${cIdx}`)}</td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    );
                }
                return (
                    <p key={key} className="md-p">
                        {block.lines.map((line, lIdx) => (
                            <React.Fragment key={`${key}-l-${lIdx}`}>
                                {lIdx > 0 && <br />}
                                {renderInline(line, `${key}-l-${lIdx}`)}
                            </React.Fragment>
                        ))}
                    </p>
                );
            })}
            {streaming && <span className="md-cursor" aria-label="Streaming" />}
        </div>
    );
}

export default MarkdownView;
