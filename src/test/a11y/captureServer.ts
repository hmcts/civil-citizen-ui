import express from 'express';
import config from 'config';
import {Server, createServer, get} from 'http';
import path from 'path';
import {readFile} from 'fs/promises';
import {translateUrlToFilePath} from '../utils/mocks/a11y/urlToFileName';
import {SESSION_EXTEND_URL} from 'routes/urls';

export function captureUrl(url: string): string {
  return url.replace(':id', '1645882162449409')
    .replace(':appId', '1720536653906339')
    .replace(':qmType', 'SEND_DOCUMENTS')
    .replace(':qmQualifyOption', 'ENFORCEMENT_REQUESTS')
    .replace(':queryId', '1')
    .replace(':documentId', '2')
    .replace(':uniqueId', '3')
    .replace(':tab', '4');
}

export interface CaptureServer {
  baseUrl: string;
  close: () => Promise<void>;
}

// Serve captures with the same built assets used by the application. A missing
// build must fail setup rather than silently test an unstyled page.
export async function startCaptureServer(urls: string[], options: {port?: number; publicDirectory?: string} = {}): Promise<CaptureServer> {
  const template = await readFile(path.resolve(__dirname, '../../../node_modules/govuk-frontend/dist/govuk/template.njk'), 'utf8');
  const bootstrap = template.match(/<script\b[^>]*>(document\.body\.className[\s\S]*?)<\/script>/)?.[1];
  if (!bootstrap) throw new Error('Accessibility requires the GOV.UK template bootstrap');
  const app = express();
  app.use(express.static(options.publicDirectory ?? path.resolve(__dirname, '../../main/public')));
  // Signed-in captures run the production timeout dialog, which renews the session on page load.
  app.post(SESSION_EXTEND_URL, (_req, res) => {
    res.json({extended: true, expiresAt: Date.now() + config.get<number>('cookieMaxAge')});
  });
  for (const url of urls) {
    app.get(captureUrl(url), async (_req, res, next) => {
      try {
        const captured = await readFile(translateUrlToFilePath(captureUrl(url)), 'utf8');
        // Historical captures predate the supported-browser marker required by
        // current components. Use the production template's feature detection,
        // preserving the captured document and any existing script attributes.
        const html = captured.replace(/(<script\b[^>]*>)\s*document\.body\.className[\s\S]*?<\/script>/i,
          (_script, opening: string) => `${opening}${bootstrap}</script>`);
        // The real i18n middleware supplies this cookie. Static captures must
        // supply it too when exercising the language script in the built bundle.
        const language = html.match(/<html\b[^>]*\blang=["'](en|cy)["']/i)?.[1];
        if (language) res.cookie('lang', language, {sameSite: 'lax'});
        res.type('html').send(html);
      } catch (error) {
        next(error);
      }
    });
  }
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Accessibility capture server has no TCP address');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  let closing: Promise<void>;
  const close = () => closing ??= new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeIdleConnections();
  });
  try {
    for (const [asset, contentType] of [['main-dev.css', /text\/css/], ['main-dev.js', /(?:text|application)\/javascript/]] as const) {
      // A readiness probe belongs to this server, not fetch's process-wide
      // keep-alive pool (which can retain a socket from a closed test server).
      await new Promise<void>((resolve, reject) => {
        const request = get(`${baseUrl}/${asset}`, {agent: false}, response => {
          response.on('error', reject);
          response.resume();
          response.on('end', () => {
            if (response.statusCode !== 200 || !contentType.test(response.headers['content-type'] ?? '')) {
              reject(new Error(`Accessibility requires built /${asset} (HTTP ${response.statusCode}). Run the development build first.`));
            } else {
              resolve();
            }
          });
        });
        request.on('error', reject);
      });
    }
    return {baseUrl, close};
  } catch (error) {
    await close();
    throw error;
  }
}
