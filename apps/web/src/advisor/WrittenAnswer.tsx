import { useState } from 'react';
import { Link } from 'react-router';
import { KNOWLEDGE_KIND_LABELS, type AskResponse, type KnowledgeKind, type SourceRef } from '@the-pocket/shared';
import { PipaResponse } from './PipaResponse';
import { ResponseMarkdown } from './ResponseMarkdown';

const kindName = (value: string) => KNOWLEDGE_KIND_LABELS[value as KnowledgeKind]?.name ?? value;
const recordLink = (itemId: string) => `/knowledge?record=${encodeURIComponent(itemId)}`;

export function WrittenAnswer({ text, sources, consulted, performance, personalReferences, fresh, onPresent }: {
  text: string; sources: SourceRef[]; consulted?: AskResponse['consulted']; performance?: AskResponse['performanceEvidence'];
  personalReferences?: string[] | null; fresh: boolean; onPresent: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const cited = [...new Map(sources.filter(source => source.title?.trim() && source.versionId).map(source => [source.versionId, {
    ...source, title: source.title.trim(), quotes: [...new Set((source.quotes ?? []).map(quote => quote.trim()).filter(Boolean))],
  }])).values()];
  const considered = [...new Map((consulted ?? []).filter(source => source.title?.trim()).map(source =>
    [source.versionId ?? source.title, source])).values()];

  async function copy() {
    const citations = cited.map(({ title, quotes }) => [title, ...quotes.map(quote => `“${quote}”`)].join('\n'));
    try {
      await navigator.clipboard.writeText([text, ...(citations.length ? ['Cited Brand Studio evidence\n' + citations.join('\n\n')] : [])].join('\n\n'));
      setCopyStatus('Response copied.');
    } catch { setCopyStatus('Automatic copy is unavailable. Select the response to copy it.'); }
  }

  return <>
    <PipaResponse fresh={fresh} identity={false} onPresent={onPresent}><ResponseMarkdown text={text} /></PipaResponse>
    {(cited.length > 0 || considered.length > 0 || Boolean(performance?.length)) && <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-medium">
        {performance?.length ? 'Evidence and sources' : cited.length ? `Approved sources (${cited.length})` : 'Knowledge consulted'}
      </summary>
      {!!performance?.length && <div className="mt-2 text-xs">
        <p className="font-semibold">Verified performance evidence supplied</p>
        <ul className="mt-1 space-y-1">{performance.map((item, index) => <li key={index}>
          <span className="font-medium">{item.metric}</span> · {item.from} to {item.through} · {item.unit} · {item.coverage} coverage.
          <span className="block break-words text-studio-muted">{item.source} · {item.evidenceOwner}</span>
        </li>)}</ul>
      </div>}
      {cited.length > 0 && <ul className="mt-2 space-y-2">{cited.map((source) => <li key={source.versionId} className="rounded border border-studio-linen p-2">
        <span className="font-medium">{source.title}</span>
        <p className="break-all text-xs text-studio-muted">{kindName(source.kind)} · Version {source.versionId}</p>
        {source.quotes.map(quote => <blockquote key={quote} className="mt-1 border-l-2 border-studio-linen pl-2 text-xs">{quote}</blockquote>)}
        {source.itemId && <Link className="text-xs underline" to={recordLink(source.itemId)}>Open record and version history</Link>}
      </li>)}</ul>}
      {considered.length > 0 && <div className="mt-3 text-xs text-studio-muted">
        <p className="font-medium">Approved knowledge consulted</p>
        <p>These records were available to Pipa. Cited evidence is shown separately.</p>
        <ul className="mt-1 list-disc pl-5">{considered.map(source => <li key={source.versionId ?? source.title}>
          {source.itemId ? <Link className="underline" to={recordLink(source.itemId)}>{source.title}</Link> : source.title}
          {' '}({kindName(source.kind)}{source.core ? ', brand core' : ''})
        </li>)}</ul>
      </div>}
    </details>}
    {!!personalReferences?.length && <div className="mt-3 text-xs text-studio-muted">
      {personalReferences.map((id, index) => <Link className="mr-3 inline-block min-h-7 underline underline-offset-2"
        key={id} to={`/assistant?conversation=${encodeURIComponent(id)}`}>
        {personalReferences.length === 1 ? 'Earlier conversation' : `Earlier conversation ${index + 1}`}
      </Link>)}
    </div>}
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <button className="min-h-9 underline underline-offset-2" type="button" onClick={() => void copy()}>Copy response</button>
      <span role="status" className="text-studio-muted">{copyStatus}</span>
    </div>
  </>;
}
