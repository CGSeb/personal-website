// Newsletter sign-up relay: receives the HTML form of a resource page, subscribes the address in
// Lumail with the secret key, then sends the visitor back to the page (`#merci` or `#erreur`).
// No dependency and no storage; addresses are never logged.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export const ENDPOINT = '/api/inscription';
const LUMAIL_URL = 'https://lumail.io/api/v2/subscribers';
const MAX_BODY_BYTES = 4096;
const MAX_ATTEMPTS = 5;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/;

/** Resource of the form's `fiche` field -> its page and the Lumail tag that sends it. */
export const RESOURCES: Readonly<Record<string, { page: string; tag: string }>> = {
  'agent-ia': { page: '/fr/fiches/agent-ia/', tag: 'fiche-agent-ia' },
  regles: { page: '/fr/fiches/regles/', tag: 'fiche-regles' },
  reapprendre: { page: '/fr/fiches/reapprendre/', tag: 'fiche-reapprendre' },
  preuves: { page: '/fr/fiches/preuves/', tag: 'fiche-preuves' },
};
const DEFAULT_PAGE = '/fr/fiches/agent-ia/';

export interface Options {
  apiKey: string | undefined;
  allowedOrigin: string;
  fetch?: typeof fetch;
  now?: () => number;
  log?: (message: string) => void;
  maxPerWindow?: number;
  windowMs?: number;
  retryDelayMs?: number;
}

function causeOf(error: unknown): { code?: string; syscall?: string } {
  return ((error as Error | undefined)?.cause as { code?: string; syscall?: string }) ?? {};
}

/** The connection never opened, so nothing was sent: trying again cannot subscribe twice. */
function failedToConnect(error: unknown): boolean {
  const cause = causeOf(error);
  return (
    cause instanceof AggregateError ||
    cause.syscall === 'connect' ||
    cause.syscall === 'getaddrinfo' ||
    cause.code === 'UND_ERR_CONNECT_TIMEOUT'
  );
}

/** Rate limit key of an address: an IPv6 visitor owns a whole /64, so it counts as one. */
export function rateKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(zeros).fill('0'), ...right]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
}

function rateLimiter(max: number, windowMs: number, now: () => number) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const since = now() - windowMs;
    for (const [k, times] of hits) if (times.at(-1)! <= since) hits.delete(k);
    const recent = (hits.get(key) ?? []).filter((time) => time > since);
    if (recent.length >= max) return false;
    hits.set(key, [...recent, now()]);
    return true;
  };
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    else if (size > 64 * MAX_BODY_BYTES) break;
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString('utf8');
}

export function createSignupServer(options: Options): Server {
  const {
    apiKey,
    allowedOrigin,
    fetch: send = fetch,
    now = Date.now,
    log = console.error,
    maxPerWindow = 5,
    windowMs = 10 * 60_000,
    retryDelayMs = 200,
  } = options;
  const allowed = rateLimiter(maxPerWindow, windowMs, now);

  async function subscribe(email: string, tag: string): Promise<boolean> {
    if (!apiKey) {
      log('LUMAIL_API_KEY is missing: sign-ups are refused');
      return false;
    }
    const signal = AbortSignal.timeout(10_000);
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await send(LUMAIL_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          // `skipDoubleOptIn` and `resubscribe` stay out: anyone can type someone else's address here.
          body: JSON.stringify({ email, tags: [tag], triggerWorkflows: true }),
          signal,
        });
        if (!response.ok) log(`Lumail answered HTTP ${response.status}`);
        return response.ok;
      } catch (error) {
        const reason =
          causeOf(error).code ?? (error instanceof Error ? error.name : 'unknown error');
        log(`Lumail is unreachable (attempt ${attempt}): ${reason}`);
        if (attempt === MAX_ATTEMPTS || signal.aborted || !failedToConnect(error)) return false;
        await new Promise((done) => setTimeout(done, retryDelayMs * attempt));
      }
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const plain = (status: number, text: string, headers: Record<string, string> = {}) =>
      void res
        .writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers })
        .end(text);
    const path = (req.url ?? '/').split('?')[0];

    if (path === '/healthz') return plain(200, 'ok');
    if (path !== ENDPOINT) return plain(404, 'Not found');
    if (req.method !== 'POST') return plain(405, 'Method not allowed', { Allow: 'POST' });
    if (req.headers.origin && req.headers.origin !== allowedOrigin) return plain(403, 'Forbidden');
    if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))
      return plain(415, 'Unsupported media type');

    const body = await readBody(req);
    if (body === null) return plain(413, 'Too large', { Connection: 'close' });

    const form = new URLSearchParams(body);
    const name = form.get('fiche') ?? '';
    const resource = Object.hasOwn(RESOURCES, name) ? RESOURCES[name] : undefined;
    const back = (anchor: 'merci' | 'erreur') =>
      void res
        .writeHead(303, {
          Location: `${resource?.page ?? DEFAULT_PAGE}#${anchor}`,
          'Cache-Control': 'no-store',
        })
        .end();

    // Hidden field: only robots fill it. They get the normal answer, so they learn nothing.
    if (form.get('site')) return back('merci');

    const email = (form.get('email') ?? '').trim();
    if (!resource || email.length > 254 || !EMAIL.test(email)) return back('erreur');

    const ip = String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? '');
    if (!allowed(rateKey(ip))) return back('erreur');

    return back((await subscribe(email, resource.tag)) ? 'merci' : 'erreur');
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      log('Unexpected error on a sign-up request');
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  server.requestTimeout = 15_000;
  return server;
}
