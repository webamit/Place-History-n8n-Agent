import React, { useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AlertCircle, ArrowRight, Loader2, Search, X } from 'lucide-react';
import { AgentReply, type QueryResult } from './components/AgentReply';

const EXAMPLE_PLACES = ['Dhaka', 'Kyoto', 'Rome', 'Alexandria'];
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

function parsePlaceFromInput(raw: string): string {
  let value = raw.trim();
  const eqMatch = value.match(/^place\s*=\s*(.+)$/i);
  if (eqMatch && eqMatch[1]) {
    value = eqMatch[1].trim();
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export default function App() {
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<QueryResult | null>(null);
  const [recentResults, setRecentResults] = useState<QueryResult[]>([]);
  const [lastAttemptedPlace, setLastAttemptedPlace] = useState<string>('');
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const parsedPlace = useMemo(() => parsePlaceFromInput(inputValue), [inputValue]);

  const queryAgent = async (rawQuery: string) => {
    const place = parsePlaceFromInput(rawQuery);
    if (!place) {
      setErrorMessage('Please enter a place name, such as Dhaka.');
      inputRef.current?.focus();
      return;
    }

    setLastAttemptedPlace(place);
    setErrorMessage(null);
    setIsLoading(true);

    const startedAt = performance.now();

    try {
      const response = await fetch(`/api/history?place=${encodeURIComponent(place)}`);
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          data && typeof data.error === 'string'
            ? data.error
            : `Request failed with status ${response.status}.`;
        throw new Error(message);
      }

      if (data?.mapQuotaExceeded) {
        setQuotaExceeded(true);
      }

      const durationMs = Math.max(100, Math.round(performance.now() - startedAt));
      const result: QueryResult = {
        place: data.place || place,
        webhookUrl:
          data.webhookUrl ||
          `https://amitk2026.app.n8n.cloud/webhook/my-history?place=${encodeURIComponent(place)}`,
        reply: data.reply || 'No reply text returned.',
        raw: data.raw ?? data,
        durationMs,
        location: data.location ?? null,
        historicalImage: data.historicalImage ?? null,
      };

      setActiveResult(result);
      setRecentResults((prev) => {
        const filtered = prev.filter(
          (item) => item.place.toLowerCase() !== result.place.toLowerCase(),
        );
        return [result, ...filtered].slice(0, 6);
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to reach the agent right now.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void queryAgent(inputValue);
  };

  const handleSelectExample = (place: string) => {
    setInputValue(place);
    void queryAgent(place);
  };

  const handleClearInput = () => {
    setInputValue('');
    setErrorMessage(null);
    inputRef.current?.focus();
  };

  const content = (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-950">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <main className="max-w-4xl mx-auto px-5 sm:px-8 py-12 sm:py-20">
        <header className="mb-8 sm:mb-10">
          <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-tight text-neutral-950 [text-wrap:balance]">
            Place History
          </h1>
          <p className="mt-3 text-[15px] sm:text-base text-neutral-600 leading-relaxed max-w-xl">
            Enter a place name or query (such as <span className="font-mono text-neutral-800">place = Dhaka</span>) to call your n8n agent and view its map, historical image, and reply below.
          </p>
        </header>

        <section
          aria-label="Place query form"
          className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-8"
        >
          <form onSubmit={handleSubmit} noValidate>
            <label
              htmlFor="place-input"
              className="block text-sm font-medium text-neutral-900 mb-2.5"
            >
              Place
            </label>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  id="place-input"
                  name="place"
                  type="text"
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (errorMessage) {
                      setErrorMessage(null);
                    }
                  }}
                  placeholder="Enter a place (e.g., Dhaka or place = Dhaka)"
                  autoComplete="off"
                  className="w-full h-12 pl-10 pr-10 text-[15px] bg-white border border-neutral-300 rounded-lg text-neutral-950 placeholder:text-neutral-400 transition-colors duration-150 focus:outline-none focus:border-neutral-950 focus-visible:ring-2 focus-visible:ring-blue-900/20"
                />
                {inputValue && (
                  <button
                    type="button"
                    onClick={handleClearInput}
                    aria-label="Clear input"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-neutral-400 hover:text-neutral-800 rounded-md transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="h-12 px-6 inline-flex items-center justify-center gap-2 bg-neutral-950 text-white text-sm font-medium rounded-lg hover:bg-neutral-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Asking Agent...</span>
                  </>
                ) : (
                  <>
                    <span>Ask Agent</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-y-2 gap-x-4 text-xs text-neutral-500">
              <div className="flex flex-wrap items-center gap-2">
                <span>Try:</span>
                {EXAMPLE_PLACES.map((place, index) => (
                  <React.Fragment key={place}>
                    <button
                      type="button"
                      onClick={() => handleSelectExample(place)}
                      disabled={isLoading}
                      className="text-neutral-700 hover:text-neutral-950 underline underline-offset-4 decoration-neutral-300 hover:decoration-neutral-950 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {place}
                    </button>
                    {index < EXAMPLE_PLACES.length - 1 && (
                      <span aria-hidden="true" className="text-neutral-300">
                        ·
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>

              {parsedPlace && (
                <div className="font-mono text-neutral-500 truncate max-w-full">
                  ?place={encodeURIComponent(parsedPlace)}
                </div>
              )}
            </div>
          </form>
        </section>

        <section aria-label="Agent response" className="mt-8" aria-live="polite">
          {errorMessage && (
            <div
              role="alert"
              className="bg-red-50/80 border border-red-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-red-950">Could not complete query</p>
                  <p className="text-sm text-red-800 mt-1">{errorMessage}</p>
                </div>
              </div>
              {lastAttemptedPlace && (
                <button
                  type="button"
                  onClick={() => void queryAgent(lastAttemptedPlace)}
                  className="px-4 py-2 text-xs font-medium text-red-900 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {isLoading && (
            <div className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8">
              <div className="flex items-center gap-2.5 text-sm text-neutral-600 mb-6">
                <Loader2 className="w-4 h-4 animate-spin text-neutral-900" aria-hidden="true" />
                <span>Waiting for agent reply, map, and historical image for “{lastAttemptedPlace}”...</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6 animate-pulse motion-reduce:animate-none">
                <div className="h-[260px] sm:h-[290px] bg-neutral-100 rounded-lg" />
                <div className="h-[260px] sm:h-[290px] bg-neutral-100 rounded-lg" />
              </div>
              <div className="space-y-3 animate-pulse motion-reduce:animate-none">
                <div className="h-4 bg-neutral-100 rounded w-full" />
                <div className="h-4 bg-neutral-100 rounded w-11/12" />
                <div className="h-4 bg-neutral-100 rounded w-4/5" />
              </div>
            </div>
          )}

          {!isLoading && !errorMessage && activeResult && (
            <AgentReply
              result={activeResult}
              hasMapsKey={Boolean(MAPS_API_KEY)}
              quotaExceeded={quotaExceeded}
              onQuotaExceeded={() => setQuotaExceeded(true)}
            />
          )}

          {!isLoading && !errorMessage && !activeResult && (
            <div className="border border-dashed border-neutral-300 rounded-xl p-8 sm:p-10 text-center">
              <p className="text-sm text-neutral-500">
                Your agent&apos;s reply, place map, and historical image will appear right here after you submit a place.
              </p>
            </div>
          )}
        </section>

        {recentResults.length > 1 && (
          <nav
            aria-label="Recent place queries"
            className="mt-6 flex flex-wrap items-center gap-2 text-xs text-neutral-500"
          >
            <span>Recent:</span>
            {recentResults.map((item, idx) => {
              const isSelected = activeResult?.place === item.place;
              return (
                <React.Fragment key={item.place}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveResult(item);
                      setInputValue(item.place);
                      setErrorMessage(null);
                    }}
                    className={`transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'font-semibold text-neutral-950 underline underline-offset-4'
                        : 'text-neutral-600 hover:text-neutral-950'
                    }`}
                  >
                    {item.place}
                  </button>
                  {idx < recentResults.length - 1 && (
                    <span aria-hidden="true" className="text-neutral-300">
                      ·
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}
      </main>
    </div>
  );

  if (MAPS_API_KEY) {
    return (
      <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'places']}>
        {content}
      </APIProvider>
    );
  }

  return content;
}
