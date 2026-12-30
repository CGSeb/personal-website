// Newsletter sign-up service (services/inscription): what reaches Lumail, and what never does.
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSignupServer,
  ENDPOINT,
  rateKey,
  RESOURCES,
  type Options,
} from '../../services/inscription/server.ts';

const ORIGIN = 'https://sebastienmichon.fr';
const PAGE = '/fr/fiches/agent-ia/';
const valid = { email: 'camille@example.com', fiche: 'agent-ia', site: '' };
let server: Server | undefined;

afterEach(async () => {
  await new Promise((done) => (server ? server.close(done) : done(undefined)));
  server = undefined;
});

async function start(options: Partial<Options> = {}) {
  const lumail = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }));
  const log = vi.fn<(message: string) => void>();
  const created = createSignupServer({
    apiKey: 'lum_test',
    allowedOrigin: ORIGIN,
    fetch: lumail,
    log,
    ...options,
  });
  server = created;
  await new Promise<void>((done) => created.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(created.address() as AddressInfo).port}`;
  const post = (form: Record<string, string>, headers: Record<string, string> = {}) =>
    fetch(base + ENDPOINT, {
      method: 'POST',
      redirect: 'manual',
      headers: { Origin: ORIGIN, ...headers },
      body: new URLSearchParams(form),
    });
  return { base, post, lumail, log };
}

describe('sign-up', () => {
  it('sends the address and the tag to Lumail, then returns to the page', async () => {
    const { post, lumail } = await start();
    const response = await post({ ...valid, email: '  camille@example.com ' });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`${PAGE}#merci`);
    expect(lumail).toHaveBeenCalledOnce();
    const [url, init] = lumail.mock.calls[0]!;
    expect(url).toBe('https://lumail.io/api/v2/subscribers');
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer lum_test');
    expect(JSON.parse(String(init!.body))).toEqual({
      email: 'camille@example.com',
      tags: ['fiche-agent-ia'],
      triggerWorkflows: true,
    });
  });

  it.each(['regles', 'preuves', 'reapprendre'])('gives each resource its own tag and page: %s', async (fiche) => {
    const { post, lumail } = await start();
    const response = await post({ ...valid, fiche });
    expect(response.headers.get('location')).toBe(`/fr/fiches/${fiche}/#merci`);
    expect(JSON.parse(String(lumail.mock.calls[0]![1]!.body)).tags).toEqual([`fiche-${fiche}`]);
  });

  it('never lets the form choose the tags or skip the confirmation', async () => {
    const { post, lumail } = await start();
    await post({ ...valid, tags: 'client', skipDoubleOptIn: 'true', resubscribe: 'true' });
    const body = JSON.parse(String(lumail.mock.calls[0]![1]!.body));
    expect(Object.keys(body).sort()).toEqual(['email', 'tags', 'triggerWorkflows']);
    expect(body.tags).toEqual(['fiche-agent-ia']);
  });

  it.each([
    ['', 'agent-ia'],
    ['camille', 'agent-ia'],
    ['camille@example', 'agent-ia'],
    ['a b@example.com', 'agent-ia'],
    [`${'a'.repeat(250)}@example.com`, 'agent-ia'],
    ['camille@example.com', 'inconnue'],
    ['camille@example.com', 'constructor'],
  ])('refuses %j for the resource %j', async (email, fiche) => {
    const { post, lumail } = await start();
    const response = await post({ email, fiche });
    expect(response.headers.get('location')).toBe(`${PAGE}#erreur`);
    expect(lumail).not.toHaveBeenCalled();
  });

  it('answers a robot normally without subscribing it', async () => {
    const { post, lumail } = await start();
    const response = await post({ ...valid, site: 'https://spam.example' });
    expect(response.headers.get('location')).toBe(`${PAGE}#merci`);
    expect(lumail).not.toHaveBeenCalled();
  });

  it('refuses another site, another method, another format and a large body', async () => {
    const { base, post, lumail } = await start();
    expect((await post(valid, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await fetch(base + ENDPOINT)).status).toBe(405);
    const json = await fetch(base + ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(valid),
    });
    expect(json.status).toBe(415);
    expect((await post({ ...valid, extra: 'x'.repeat(5000) })).status).toBe(413);
    expect((await fetch(`${base}/other`)).status).toBe(404);
    expect(lumail).not.toHaveBeenCalled();
  });

  it('limits sign-ups per visitor, and lets them back after the window', async () => {
    let time = 1_000_000;
    const { post, lumail } = await start({ now: () => time, maxPerWindow: 2, windowMs: 1000 });
    const send = async (ip: string) =>
      (await post(valid, { 'X-Real-IP': ip })).headers.get('location');
    expect(await send('203.0.113.1')).toBe(`${PAGE}#merci`);
    expect(await send('203.0.113.1')).toBe(`${PAGE}#merci`);
    expect(await send('203.0.113.1')).toBe(`${PAGE}#erreur`);
    expect(await send('203.0.113.2')).toBe(`${PAGE}#merci`);
    time += 1001;
    expect(await send('203.0.113.1')).toBe(`${PAGE}#merci`);
    expect(lumail).toHaveBeenCalledTimes(4);
  });

  it.each<[string, Partial<Options>]>([
    ['Lumail refuses', { fetch: async () => new Response('', { status: 500 }) }],
    [
      'Lumail is down',
      {
        fetch: async () => {
          throw new TypeError('camille@example.com lum_test');
        },
      },
    ],
    ['the key is missing', { apiKey: undefined }],
  ])('shows the error when %s, and logs neither the address nor the key', async (_, options) => {
    const { post, log } = await start(options);
    expect((await post(valid)).headers.get('location')).toBe(`${PAGE}#erreur`);
    expect(log).toHaveBeenCalled();
    expect(log.mock.calls.flat().join()).not.toMatch(/camille|lum_test/);
  });
});

describe('lost connections to Lumail', () => {
  const lost = () =>
    new TypeError('fetch failed', {
      cause: Object.assign(new AggregateError([]), { code: 'ETIMEDOUT' }),
    });

  it('tries again when the connection never opened', async () => {
    const lumail = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(lost())
      .mockRejectedValueOnce(lost())
      .mockResolvedValue(new Response('{}', { status: 200 }));
    const { post, log } = await start({ fetch: lumail, retryDelayMs: 1 });
    expect((await post(valid)).headers.get('location')).toBe(`${PAGE}#merci`);
    expect(lumail).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith('Lumail is unreachable (attempt 1): ETIMEDOUT');
  });

  it('gives up after five attempts', async () => {
    const lumail = vi.fn<typeof fetch>().mockImplementation(async () => {
      throw lost();
    });
    const { post } = await start({ fetch: lumail, retryDelayMs: 1 });
    expect((await post(valid)).headers.get('location')).toBe(`${PAGE}#erreur`);
    expect(lumail).toHaveBeenCalledTimes(5);
  });

  it('never repeats a request that may have been received', async () => {
    const lumail = vi.fn<typeof fetch>().mockRejectedValue(
      new TypeError('fetch failed', {
        cause: Object.assign(new Error('read'), { code: 'ECONNRESET', syscall: 'read' }),
      }),
    );
    const { post } = await start({ fetch: lumail, retryDelayMs: 1 });
    expect((await post(valid)).headers.get('location')).toBe(`${PAGE}#erreur`);
    expect(lumail).toHaveBeenCalledOnce();
  });
});

describe('resources', () => {
  it('each one has a page on the site', () => {
    for (const { page } of Object.values(RESOURCES))
      expect(existsSync(`src/pages${page}index.astro`), page).toBe(true);
  });
});

describe('rateKey', () => {
  it('counts an IPv6 /64 as one visitor', () => {
    expect(rateKey('2001:db8:1:2:aaaa::1')).toBe(rateKey('2001:0db8:1:2::ffff'));
    expect(rateKey('2001:db8:1:2::1')).not.toBe(rateKey('2001:db8:1:3::1'));
    expect(rateKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(rateKey('203.0.113.9')).toBe('203.0.113.9');
  });
});
