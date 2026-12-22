import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', map: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8', xml: 'application/xml', vtt: 'text/vtt; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', wasm: 'application/wasm', glb: 'model/gltf-binary',
  ogg: 'audio/ogg', opus: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', webm: 'video/webm', mp4: 'video/mp4',
};
const COMPRESS = /^(html|m?js|css|json|map|webmanifest|txt|xml|vtt|svg|wasm|ttf)$/;
/** Vite puts a content hash in these names, so the bytes behind a URL never change. */
const HASHED = /^\/assets\/.+-[\w-]{8,}\.\w+$/;

const br = promisify(brotliCompress), gz = promisify(gzip);
const pack = async (file: string, how: 'br' | 'gzip') => {
  const raw = await readFile(file);
  return how === 'gzip' ? gz(raw) : br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
};

function accepted(header: string | string[] | undefined): 'br' | 'gzip' | null {
  const offers = String(header ?? '').split(',').filter((e) => !/;\s*q=0(\.0*)?\s*$/.test(e)).map((e) => e.split(';')[0]!.trim());
  return offers.includes('br') ? 'br' : offers.includes('gzip') ? 'gzip' : null;
}

/** Parses a single byte range. Null means send the whole file, 'bad' means it cannot be satisfied. */
export function parseRange(header: string | undefined, size: number): [number, number] | 'bad' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < start) return null;
  return start >= size || (!m[1] && Number(m[2]) === 0) ? 'bad' : [start, end];
}

/** Serves one folder. Only files inside it can be reached. */
export function staticFiles(dir: string) {
  const root = resolve(dir);
  const packed = new Map<string, { tag: string; body: Promise<Buffer> }>();

  /** Resolves a URL path to a file inside the folder, or null. Dot files are never served. */
  async function find(path: string) {
    const file = resolve(root, `.${path}`);
    if (!file.startsWith(root + sep) || /[\\\0]|\/\./.test(path)) return null;
    const s = await stat(file).catch(() => null);
    return s?.isFile() ? { file, size: s.size, tag: `${s.size.toString(36)}-${Math.trunc(s.mtimeMs).toString(36)}` } : null;
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const fail = (code: number, text: string, headers = {}) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers }).end(text); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Method not allowed', { allow: 'GET, HEAD' });
    let path: string;
    try { path = decodeURIComponent((req.url ?? '/').split(/[?#]/)[0]!); } catch { return fail(400, 'Bad path'); }
    if (path === '/') path = '/index.html';

    let hit = await find(path);
    if (!hit) {
      const navigation = !extname(path) && (req.headers['sec-fetch-mode'] === 'navigate' || /\btext\/html\b/.test(req.headers.accept ?? ''));
      if (!navigation) return fail(path === '/index.html' ? 503 : 404, path === '/index.html' ? 'The game is not built yet. Run: npm run build' : 'Not found');
      path = '/index.html';
      hit = await find(path);
      if (!hit) return fail(503, 'The game is not built yet. Run: npm run build');
    }

    const ext = extname(hit.file).slice(1).toLowerCase(), squash = COMPRESS.test(ext) && hit.size > 1000;
    const range = parseRange(req.headers.range, hit.size);
    const how = squash && !range ? accepted(req.headers['accept-encoding']) : null;
    const etag = `"${hit.tag}${how ? `-${how}` : ''}"`;
    res.setHeader('content-type', TYPES[ext] ?? 'application/octet-stream');
    res.setHeader('cache-control', HASHED.test(path) ? 'public, max-age=31536000, immutable' : ext === 'html' ? 'no-cache' : 'public, max-age=3600');
    res.setHeader('etag', etag);
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('accept-ranges', 'bytes');
    if (squash) res.setHeader('vary', 'accept-encoding');
    if (req.headers['if-none-match']?.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) return void res.writeHead(304).end();

    if (how) {
      const id = `${hit.file}|${how}`;
      let entry = packed.get(id);
      if (entry?.tag !== hit.tag) packed.set(id, (entry = { tag: hit.tag, body: pack(hit.file, how) }));
      const body = await entry!.body.catch((e: unknown) => { packed.delete(id); throw e; });
      return void res.writeHead(200, { 'content-encoding': how, 'content-length': body.length }).end(req.method === 'HEAD' ? undefined : body);
    }

    // A range for an older version of the file must get the whole new file.
    const part = req.headers['if-range'] && req.headers['if-range'] !== etag ? null : range;
    if (part === 'bad') return fail(416, 'Range not satisfiable', { 'content-range': `bytes */${hit.size}` });
    const [start, end] = part ?? [0, hit.size - 1];
    res.writeHead(part ? 206 : 200, { 'content-length': end - start + 1, ...(part && { 'content-range': `bytes ${start}-${end}/${hit.size}` }) });
    if (req.method === 'HEAD' || hit.size === 0) return void res.end();
    const file = createReadStream(hit.file, { start, end });
    file.on('error', () => res.destroy());
    res.on('close', () => file.destroy());
    file.pipe(res);
  };
}
