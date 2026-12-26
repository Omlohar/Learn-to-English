import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_TTS_LANGS = new Set([
  'en-IN', 'en-US', 'en',
  'hi', 'mr', 'bn', 'gu', 'pa', 'te', 'ta', 'kn', 'ml', 'ur', 'ne',
  'es', 'fr', 'de', 'pt', 'ru', 'ar', 'tr', 'it', 'zh-CN', 'zh-TW',
  'ja', 'ko', 'id', 'vi', 'th',
]);

const MAX_TTS_QUERY_LEN = 200;
const TTS_TIMEOUT_MS = 8000;
const MAX_TTS_AUDIO_BYTES = 2 * 1024 * 1024;

// Light per-IP burst limiter to keep the public TTS proxy healthy
const rateHits = new Map<string, number[]>();
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQ = 40;

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const prev = rateHits.get(clientKey) || [];
  const fresh = prev.filter((t) => now - t < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQ) {
    rateHits.set(clientKey, fresh);
    return true;
  }
  fresh.push(now);
  rateHits.set(clientKey, fresh);
  if (rateHits.size > 500) {
    for (const [k, times] of rateHits) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) {
        rateHits.delete(k);
      }
    }
  }
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Same-origin TTS audio relay so Web Audio Voice Booster works without CORS blocking
  app.get('/api/tts', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many audio requests' });
      return;
    }

    const rawLang = typeof req.query.tl === 'string' ? req.query.tl.trim() : '';
    const rawText = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (!ALLOWED_TTS_LANGS.has(rawLang)) {
      res.status(400).json({ error: 'Unsupported language code' });
      return;
    }
    if (!rawText || rawText.length > MAX_TTS_QUERY_LEN) {
      res.status(400).json({ error: 'Invalid text length' });
      return;
    }

    const upstreamUrl = new URL('https://translate.google.com/translate_tts');
    upstreamUrl.searchParams.set('ie', 'UTF-8');
    upstreamUrl.searchParams.set('client', 'tw-ob');
    upstreamUrl.searchParams.set('tl', rawLang);
    upstreamUrl.searchParams.set('q', rawText);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);

    try {
      const upstream = await fetch(upstreamUrl.href, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://translate.google.com/',
        },
      });

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!upstream.ok || !contentType.startsWith('audio/')) {
        res.status(502).json({ error: 'Audio stream unavailable' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_TTS_AUDIO_BYTES) {
        res.status(502).json({ error: 'Audio payload too large' });
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_TTS_AUDIO_BYTES) {
        res.status(502).json({ error: 'Invalid audio payload' });
        return;
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(buf);
    } catch {
      res.status(502).json({ error: 'Failed to reach audio service' });
    } finally {
      clearTimeout(timer);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // HMR is disabled in this environment; prevent Vite 8's bundled client from
    // opening a failing WebSocket to port 24678 on every page load.
    app.use((req, res, next) => {
      if (req.path !== '/@vite/client') {
        next();
        return;
      }
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      req.headers['accept-encoding'] = 'identity';

      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = ((chunk: unknown) => {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        res.write = origWrite;
        res.end = origEnd;
        const raw = Buffer.concat(chunks).toString('utf8');
        const patched = raw
          .replace('await wsTransport.connect(handlers);', 'return;')
          .replace('await wsTransport.disconnect();', 'return;')
          .replace('wsTransport.send(data);', 'return;');
        const out = Buffer.from(patched, 'utf8');
        res.removeHeader('content-encoding');
        res.removeHeader('etag');
        res.setHeader('cache-control', 'no-store');
        res.setHeader('content-length', String(out.byteLength));
        return origEnd(out);
      }) as typeof res.end;

      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build missing');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    process.stdout.write(`ReadMaster server listening on http://0.0.0.0:${port}\n`);
  });
}

void startServer();
