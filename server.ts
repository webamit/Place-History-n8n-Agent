import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const N8N_WEBHOOK_BASE = 'https://amitk2026.app.n8n.cloud/webhook/my-history';
const PORT = Number(process.env.PORT) || 3000;

interface GeocodeLocation {
  lat: number;
  lng: number;
  formattedAddress: string;
  placeId?: string;
  viewport?: {
    low: { lat: number; lng: number };
    high: { lat: number; lng: number };
  };
}

interface HistoricalImageInfo {
  imageUrl: string;
  title: string;
  caption: string;
  sourceUrl: string;
}

function normalizePlaceQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  let value = raw.trim();
  if (!value) {
    return null;
  }

  // Support natural inputs like "place = Dhaka" or "place=Dhaka"
  const eqMatch = value.match(/^place\s*=\s*(.+)$/i);
  if (eqMatch && eqMatch[1]) {
    value = eqMatch[1].trim();
  }

  // Strip surrounding quotes if the user typed place="Dhaka"
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  if (!value || value.length > 200) {
    return null;
  }

  return value;
}

function extractReplyText(payload: unknown): string {
  if (typeof payload === 'string') {
    return payload.trim();
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return '';
    }
    if (payload.length === 1) {
      return extractReplyText(payload[0]);
    }
    return payload
      .map((item) => extractReplyText(item))
      .filter(Boolean)
      .join('\n\n');
  }

  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const preferredKeys = [
      'output',
      'reply',
      'response',
      'text',
      'message',
      'history',
      'answer',
      'result',
      'content',
      'data',
    ];

    for (const key of preferredKeys) {
      if (key in record && record[key] != null) {
        const extracted = extractReplyText(record[key]);
        if (extracted) {
          return extracted;
        }
      }
    }

    return JSON.stringify(payload, null, 2);
  }

  return String(payload ?? '');
}

async function geocodePlaceServer(place: string): Promise<{
  location: GeocodeLocation | null;
  quotaExceeded: boolean;
}> {
  const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return { location: null, quotaExceeded: false };
  }

  try {
    const endpoint = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(place)}`;
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'results.placeId,results.location,results.viewport,results.formattedAddress',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (response.status === 429) {
      return { location: null, quotaExceeded: true };
    }

    const data = (await response.json().catch(() => null)) as {
      error?: { status?: string };
      results?: Array<{
        placeId?: string;
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        viewport?: {
          low?: { latitude?: number; longitude?: number };
          high?: { latitude?: number; longitude?: number };
        };
      }>;
    } | null;

    if (data?.error?.status === 'RESOURCE_EXHAUSTED') {
      return { location: null, quotaExceeded: true };
    }

    if (!response.ok || !data?.results?.length) {
      return { location: null, quotaExceeded: false };
    }

    const first = data.results[0];
    const lat = first.location?.latitude;
    const lng = first.location?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') {
      return { location: null, quotaExceeded: false };
    }

    const viewport =
      first.viewport?.low?.latitude != null &&
      first.viewport?.low?.longitude != null &&
      first.viewport?.high?.latitude != null &&
      first.viewport?.high?.longitude != null
        ? {
            low: {
              lat: first.viewport.low.latitude,
              lng: first.viewport.low.longitude,
            },
            high: {
              lat: first.viewport.high.latitude,
              lng: first.viewport.high.longitude,
            },
          }
        : undefined;

    return {
      location: {
        lat,
        lng,
        formattedAddress: first.formattedAddress || place,
        placeId: first.placeId,
        viewport,
      },
      quotaExceeded: false,
    };
  } catch {
    return { location: null, quotaExceeded: false };
  }
}

function isPhotographicImageUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    return false;
  }
  const lower = url.split('?')[0].toLowerCase();
  return !lower.endsWith('.svg') && !lower.endsWith('.ogv') && !lower.endsWith('.webm');
}

async function fetchWikiSummary(slug: string): Promise<HistoricalImageInfo | null> {
  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'PlaceHistoryAgent/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      type?: string;
      title?: string;
      description?: string;
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };

    if (data.type === 'disambiguation') {
      return null;
    }

    // Prefer thumbnail (~330-800px) or originalimage if valid photo
    const candidate = isPhotographicImageUrl(data.originalimage?.source)
      ? data.originalimage!.source
      : isPhotographicImageUrl(data.thumbnail?.source)
        ? data.thumbnail!.source
        : null;

    if (!candidate) {
      return null;
    }

    return {
      imageUrl: candidate,
      title: data.title || slug.replace(/_/g, ' '),
      caption: data.description || `Archival view of ${data.title || slug}`,
      sourceUrl: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(slug)}`,
    };
  } catch {
    return null;
  }
}

async function fetchHistoricalImage(place: string): Promise<HistoricalImageInfo | null> {
  const clean = place.trim().replace(/\s+/g, '_');
  const [historyArticle, placeArticle] = await Promise.all([
    fetchWikiSummary(`History_of_${clean}`),
    fetchWikiSummary(clean),
  ]);

  return historyArticle || placeArticle || null;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/api/history', async (req: Request, res: Response) => {
    const place = normalizePlaceQuery(req.query.place);
    if (!place) {
      res.status(400).json({
        error: 'Please enter a valid place name (up to 200 characters).',
      });
      return;
    }

    const webhookUrl = new URL(N8N_WEBHOOK_BASE);
    webhookUrl.searchParams.set('place', place);

    try {
      const [upstreamResult, geocodeResult, historicalImage] = await Promise.all([
        fetch(webhookUrl.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
          },
          signal: AbortSignal.timeout(45000),
        }),
        geocodePlaceServer(place),
        fetchHistoricalImage(place),
      ]);

      const contentType = upstreamResult.headers.get('content-type') || '';
      const rawText = await upstreamResult.text();

      if (!upstreamResult.ok) {
        res
          .status(upstreamResult.status >= 400 && upstreamResult.status < 600 ? upstreamResult.status : 502)
          .json({
            error: `Agent returned status ${upstreamResult.status}.`,
            details: rawText.slice(0, 500),
          });
        return;
      }

      let parsedPayload: unknown = rawText;
      if (
        contentType.includes('application/json') ||
        rawText.trim().startsWith('{') ||
        rawText.trim().startsWith('[')
      ) {
        try {
          parsedPayload = JSON.parse(rawText);
        } catch {
          parsedPayload = rawText;
        }
      }

      const reply = extractReplyText(parsedPayload);
      res.json({
        place,
        webhookUrl: webhookUrl.toString(),
        reply: reply || 'The agent returned an empty response.',
        raw: parsedPayload,
        location: geocodeResult.location,
        mapQuotaExceeded: geocodeResult.quotaExceeded,
        historicalImage,
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'The n8n agent took too long to respond. Please try again.'
          : 'Could not reach the n8n agent right now. Please try again.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
