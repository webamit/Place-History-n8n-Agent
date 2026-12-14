import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Landmark } from 'lucide-react';
import { PlaceMap, type PlaceLocation } from './PlaceMap';

export interface HistoricalImage {
  imageUrl: string;
  title: string;
  caption: string;
  sourceUrl: string;
}

export interface QueryResult {
  place: string;
  webhookUrl: string;
  reply: string;
  raw: unknown;
  durationMs: number;
  location: PlaceLocation | null;
  historicalImage: HistoricalImage | null;
}

interface AgentReplyProps {
  result: QueryResult;
  hasMapsKey: boolean;
  quotaExceeded: boolean;
  onQuotaExceeded: () => void;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-neutral-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[0.9em] bg-neutral-100 text-neutral-900 px-1.5 py-0.5 rounded"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeProse({ text }: { text: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4 max-w-prose text-[16px] leading-[1.75] text-neutral-800">
      {blocks.map((block, index) => {
        const lines = block.split('\n').map((l) => l.trimEnd());

        if (lines.length === 1) {
          const headingMatch = lines[0].match(/^(#{1,3})\s+(.+)$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            const content = headingMatch[2];
            if (level === 1) {
              return (
                <h3 key={index} className="font-serif text-2xl font-medium text-neutral-950 pt-2">
                  {renderInlineFormatting(content)}
                </h3>
              );
            }
            return (
              <h4 key={index} className="text-lg font-semibold text-neutral-950 pt-1">
                {renderInlineFormatting(content)}
              </h4>
            );
          }
        }

        const isBulletList = lines.every((line) => /^[-*•]\s+/.test(line.trim()));
        if (isBulletList) {
          return (
            <ul key={index} className="list-disc pl-5 space-y-2 text-neutral-800">
              {lines.map((line, li) => (
                <li key={li}>{renderInlineFormatting(line.trim().replace(/^[-*•]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }

        const isOrderedList = lines.every((line) => /^\d+\.\s+/.test(line.trim()));
        if (isOrderedList) {
          return (
            <ol key={index} className="list-decimal pl-5 space-y-2 text-neutral-800">
              {lines.map((line, li) => (
                <li key={li}>{renderInlineFormatting(line.trim().replace(/^\d+\.\s+/, ''))}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={index}>
            {lines.map((line, li) => (
              <React.Fragment key={li}>
                {renderInlineFormatting(line)}
                {li < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function HistoricalImagePanel({
  place,
  historicalImage,
}: {
  place: string;
  historicalImage: HistoricalImage | null;
}) {
  const [imageError, setImageError] = useState(false);

  if (!historicalImage || imageError) {
    return (
      <div className="flex flex-col">
        <div className="h-[260px] sm:h-[290px] w-full rounded-lg border border-neutral-200 bg-gradient-to-br from-neutral-100 via-neutral-50 to-stone-100 flex flex-col items-center justify-center p-6 text-center">
          <Landmark className="w-7 h-7 text-neutral-400 mb-2.5" aria-hidden="true" />
          <p className="font-serif text-lg text-neutral-800">{place}</p>
          <p className="text-xs text-neutral-500 mt-1">
            Archival image unavailable for this query
          </p>
        </div>
        <p className="mt-2 text-xs text-neutral-500 truncate">Historical archive</p>
      </div>
    );
  }

  return (
    <figure className="flex flex-col">
      <div className="h-[260px] sm:h-[290px] w-full rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100">
        <img
          src={historicalImage.imageUrl}
          alt={`Historical or landmark view of ${historicalImage.title}`}
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className="w-full h-full object-cover"
        />
      </div>
      <figcaption className="mt-2 flex items-center justify-between gap-3 text-xs text-neutral-500">
        <span className="truncate">{historicalImage.caption}</span>
        <a
          href={historicalImage.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950 underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          <span>Source</span>
          <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
      </figcaption>
    </figure>
  );
}

export function AgentReply({
  result,
  hasMapsKey,
  quotaExceeded,
  onQuotaExceeded,
}: AgentReplyProps) {
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const textToCopy =
      viewMode === 'raw' ? JSON.stringify(result.raw, null, 2) : result.reply;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const formattedSeconds = (result.durationMs / 1000).toFixed(1);

  return (
    <article
      aria-label={`Agent reply for ${result.place}`}
      className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 mb-6 border-b border-neutral-200">
        <div>
          <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1.5">
            <span>Agent Reply</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formattedSeconds}s</span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-neutral-950">
            {result.place}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-neutral-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('formatted')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'formatted'
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Formatted
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'raw'
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Raw JSON
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900"
            aria-label="Copy reply"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-6 mb-6 border-b border-neutral-200 items-stretch">
        <PlaceMap
          placeName={result.place}
          initialLocation={result.location}
          hasMapsKey={hasMapsKey}
          quotaExceeded={quotaExceeded}
          onQuotaExceeded={onQuotaExceeded}
        />
        <HistoricalImagePanel
          key={result.place}
          place={result.place}
          historicalImage={result.historicalImage}
        />
      </div>

      {viewMode === 'formatted' ? (
        <SafeProse text={result.reply} />
      ) : (
        <pre className="font-mono text-xs sm:text-sm leading-relaxed bg-neutral-50 border border-neutral-200 rounded-lg p-4 overflow-x-auto text-neutral-800">
          {typeof result.raw === 'string'
            ? result.raw
            : JSON.stringify(result.raw, null, 2)}
        </pre>
      )}

      <div className="mt-6 pt-4 border-t border-neutral-100 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
        <span>Query sent:</span>
        <code className="font-mono text-neutral-700 break-all">{result.webhookUrl}</code>
      </div>
    </article>
  );
}
