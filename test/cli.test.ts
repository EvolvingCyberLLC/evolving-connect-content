import { createServer, type IncomingMessage, type Server } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { orderTexts, run } from '../src/cli.js';

interface Received {
  method?: string;
  url?: string;
  token?: string;
  body?: { keys: Array<Record<string, unknown>>; [field: string]: unknown };
}

let dir: string;
let server: Server;
let apiUrl: string;
let received: Received;
let reply: { status: number; body: unknown };

function io(env: Record<string, string | undefined> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: { log: (m: string) => out.push(m), error: (m: string) => err.push(m), env, cwd: dir },
  };
}

async function readBody(request: IncomingMessage): Promise<string> {
  let data = '';
  for await (const chunk of request) data += chunk;
  return data;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'connect-content-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'Home.tsx'), [
    'export const Home = () => (',
    '  <section>',
    '    <h1>{t("home.hero.title", "Premium Door Security", { max: 80 })}</h1>',
    '    <p>{t("home.hero.subtitle", "Since 2010", { type: "multiline", label: "Subtitle" })}</p>',
    '  </section>',
    ');',
  ].join('\n'));
  received = {};
  reply = { status: 200, body: { data: { active: 2, added: 2, updated: 0, reactivated: 0, markedUnused: 0 } } };
  server = createServer(async (request, response) => {
    const text = await readBody(request);
    received = {
      method: request.method,
      url: request.url,
      token: request.headers['x-content-sync-token'] as string | undefined,
      body: text ? JSON.parse(text) : undefined,
    };
    response.writeHead(reply.status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  apiUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

describe('connect-content scan', () => {
  it('lists texts and succeeds', async () => {
    const { io: cli, out } = io();
    expect(await run(['scan'], cli)).toBe(0);
    expect(out.join('\n')).toContain('home.hero.title (max 80)  src/Home.tsx:3');
    expect(out.join('\n')).toContain('2 text(s) found.');
  });

  it('fails on a problem', async () => {
    writeFileSync(join(dir, 'src', 'Bad.tsx'), 't("bad.key", "x")');
    const { io: cli, err } = io();
    expect(await run(['scan'], cli)).toBe(1);
    expect(err.join('\n')).toContain("src/Bad.tsx:1  'bad.key': key needs at least 3 parts");
  });
});

describe('connect-content sync', () => {
  it('sends every text with the token', async () => {
    const { io: cli, out } = io({
      CONNECT_API_URL: apiUrl,
      CONNECT_SITE_KEY: 'acme',
      CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret',
    });

    expect(await run(['sync'], cli)).toBe(0);

    expect(received.method).toBe('PUT');
    expect(received.url).toBe('/api/v1/integrations/sites/acme/content/keys');
    expect(received.token).toBe('ecs_secret');
    expect(received.body?.keys).toEqual([
      { key: 'home.hero.title', type: 'TEXT', maxLength: 80, defaultValue: 'Premium Door Security' },
      { key: 'home.hero.subtitle', type: 'MULTILINE_TEXT', label: 'Subtitle', defaultValue: 'Since 2010' },
    ]);
    expect(out.join('\n')).toContain('Synced 2 text(s): 2 added');
  });

  it('skips without a token, unless required', async () => {
    const env = { CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme' };
    const lenient = io(env);
    expect(await run(['sync'], lenient.io)).toBe(0);
    expect(lenient.out.join('\n')).toContain('Skipping sync: CONNECT_CONTENT_SYNC_TOKEN not set.');
    expect(received.method).toBeUndefined();

    const strict = io(env);
    expect(await run(['sync', '--required'], strict.io)).toBe(1);
  });

  it('sends nothing when the code has a problem', async () => {
    writeFileSync(join(dir, 'src', 'Bad.tsx'), 't("home.hero.title", "Different default")');
    const { io: cli, err } = io({
      CONNECT_API_URL: apiUrl,
      CONNECT_SITE_KEY: 'acme',
      CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret',
    });

    expect(await run(['sync'], cli)).toBe(1);
    expect(received.method).toBeUndefined();
    expect(err.join('\n')).toContain('Nothing was sent');
  });

  it('fails the build when Evolving Connect refuses the texts', async () => {
    reply = { status: 401, body: { message: 'Invalid website content sync token.' } };
    const { io: cli, err } = io({
      CONNECT_API_URL: apiUrl,
      CONNECT_SITE_KEY: 'acme',
      CONNECT_CONTENT_SYNC_TOKEN: 'ecs_wrong',
    });

    expect(await run(['sync'], cli)).toBe(1);
    expect(err.join('\n')).toContain('Sync failed (401): Invalid website content sync token.');
  });

  it('only warns when Evolving Connect is unreachable', async () => {
    const env = { CONNECT_API_URL: 'http://127.0.0.1:1', CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_x' };
    expect(await run(['sync'], io(env).io)).toBe(0);
    expect(await run(['sync', '--required'], io(env).io)).toBe(1);
  });

  it('reads the website template variable names', async () => {
    const { io: cli } = io({
      VITE_EVOLVING_API_URL: apiUrl,
      VITE_EVOLVING_SITE_KEY: 'main-website',
      CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret',
    });
    expect(await run(['sync'], cli)).toBe(0);
    expect(received.url).toBe('/api/v1/integrations/sites/main-website/content/keys');
  });

  it('falls back to the config file, and variables win over it', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ apiUrl, siteKey: 'from-config' }));
    expect(await run(['sync'], io({ CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' }).io)).toBe(0);
    expect(received.url).toBe('/api/v1/integrations/sites/from-config/content/keys');

    expect(await run(['sync'], io({ CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret', CONNECT_SITE_KEY: 'from-env' }).io)).toBe(0);
    expect(received.url).toBe('/api/v1/integrations/sites/from-env/content/keys');
  });

  it('reports an invalid config file', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), '{ nope');
    const { io: cli, err } = io();
    expect(await run(['scan'], cli)).toBe(1);
    expect(err.join('\n')).toContain('connect-content.config.json is not valid JSON');
  });

  it('sends the built-in sections to hide when configured', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ hideBuiltInSections: ['hero', 'hero'] }));
    reply = { status: 200, body: { data: { active: 2, added: 2, hiddenSections: ['hero'] } } };
    const { io: cli, out } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(0);
    expect(received.body?.hiddenSections).toEqual(['hero']);
    expect(out.join('\n')).toContain('Hidden from editors: hero.');
  });

  it('sends which built-in values to copy and reports the result', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({
      hideBuiltInSections: ['hero'],
      copyBuiltInValues: { 'hero.subtitle': 'home.hero.subtitle', 'hero.title': 'home.hero.title' },
    }));
    reply = {
      status: 200,
      body: { data: { active: 2, copiedValues: 1, skippedCopies: ['hero.title -> home.hero.title (en): too long'] } },
    };
    const { io: cli, out, err } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(0);
    expect(received.body?.builtInCopies).toEqual({ 'hero.subtitle': 'home.hero.subtitle', 'hero.title': 'home.hero.title' });
    expect(out.join('\n')).toContain('Copied 1 published value(s)');
    expect(err.join('\n')).toContain('warning not copied: hero.title -> home.hero.title (en): too long');
  });

  it('refuses copies that cannot work', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({
      hideBuiltInSections: ['hero'],
      copyBuiltInValues: { 'about.body': 'home.hero.title', 'hero.subtitle': 'home.hero.missing', subtitle: 'home.hero.title' },
    }));
    const { io: cli, err } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(1);
    expect(received.method).toBeUndefined();
    const text = err.join('\n');
    expect(text).toContain("'about.body': add 'about' to hideBuiltInSections to copy from it");
    expect(text).toContain("'hero.subtitle' copies to 'home.hero.missing', which is not a t() text or img() image in the code");
    expect(text).toContain("'subtitle' must be a built-in section and field");
  });

  it('sends texts in the configured section order', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ sectionOrder: ['home.hero'] }));
    const { io: cli } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });
    expect(await run(['sync'], cli)).toBe(0);
    expect(received.body?.keys.map((key) => key.key)).toEqual(['home.hero.title', 'home.hero.subtitle']);
  });

  it('refuses a sectionOrder that is not a list of names', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ sectionOrder: 'home.hero' }));
    const { io: cli, err } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });
    expect(await run(['sync'], cli)).toBe(1);
    expect(err.join('\n')).toContain('sectionOrder must be a list of section names');
  });

  it('does not send hiddenSections when the setting is absent', async () => {
    const { io: cli } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });
    expect(await run(['sync'], cli)).toBe(0);
    expect(received.body).not.toHaveProperty('hiddenSections');
    expect(received.body).not.toHaveProperty('builtInCopies');
  });

  it('refuses sections that cannot be hidden', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ hideBuiltInSections: ['seo', 'heros'] }));
    const { io: cli, err } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(1);
    expect(received.method).toBeUndefined();
    expect(err.join('\n')).toContain('hideBuiltInSections cannot contain seo, heros');
  });

  it('sends renamed keys and reports the copied wording', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({
      renamedKeys: { 'home.intro.title': 'home.hero.title' },
    }));
    reply = { status: 200, body: { data: { active: 2, renamedValues: 1 } } };
    const { io: cli, out } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(0);
    expect(received.body?.renamedKeys).toEqual({ 'home.intro.title': 'home.hero.title' });
    expect(out.join('\n')).toContain('Copied 1 text(s) from renamed keys into drafts');
  });

  it('refuses renames that cannot work', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({
      renamedKeys: {
        'home.hero.title': 'home.hero.subtitle',
        'home.intro.title': 'home.hero.missing',
        intro: 'home.hero.title',
      },
    }));
    const { io: cli, err } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(1);
    expect(received.method).toBeUndefined();
    const text = err.join('\n');
    expect(text).toContain("'home.hero.title' is still used in the code, so it was not renamed");
    expect(text).toContain("'home.intro.title' is renamed to 'home.hero.missing', which is not a t() text or img() image in the code");
    expect(text).toContain("'intro': key needs at least 3 parts");
  });

  it('warns about removed texts that still have published wording', async () => {
    reply = { status: 200, body: { data: { active: 2, markedUnused: 1, unusedWithPublishedValues: ['home.contact.email'] } } };
    const { io: cli, err } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });

    expect(await run(['sync'], cli)).toBe(0);
    const text = err.join('\n');
    expect(text).toContain('1 text(s) removed from the code still have published wording');
    expect(text).toContain('home.contact.email');
    expect(text).toContain('"renamedKeys": { "home.contact.email": "<new key>" }');
  });

  it('sends rebuildOnPublish when set, and refuses anything but true or false', async () => {
    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ rebuildOnPublish: false }));
    reply = { status: 200, body: { data: { active: 2, rebuildOnPublish: false } } };
    const env = { CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' };
    const first = io(env);
    expect(await run(['sync'], first.io)).toBe(0);
    expect(received.body?.rebuildOnPublish).toBe(false);
    expect(first.out.join('\n')).toContain('Publishing texts does not rebuild the website');

    writeFileSync(join(dir, 'connect-content.config.json'), JSON.stringify({ rebuildOnPublish: 'no' }));
    received = {};
    const second = io(env);
    expect(await run(['sync'], second.io)).toBe(1);
    expect(received.method).toBeUndefined();
    expect(second.err.join('\n')).toContain('rebuildOnPublish must be true or false');
  });

  it('does not send renamedKeys or rebuildOnPublish when they are absent', async () => {
    const { io: cli } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', CONNECT_CONTENT_SYNC_TOKEN: 'ecs_secret' });
    expect(await run(['sync'], cli)).toBe(0);
    expect(received.body).not.toHaveProperty('renamedKeys');
    expect(received.body).not.toHaveProperty('rebuildOnPublish');
  });

  it('prints the request in a dry run', async () => {
    const { io: cli, out } = io();
    expect(await run(['sync', '--dry-run'], cli)).toBe(0);
    expect(out.join('\n')).toContain('"key": "home.hero.title"');
    expect(received.method).toBeUndefined();
  });
});

describe('orderTexts', () => {
  const texts = [
    { key: 'home.contact.phone' },
    { key: 'home.hero.title' },
    { key: 'home.trust.first' },
    { key: 'home.hero.subtitle' },
    { key: 'about.story.body' },
    { key: 'home.contact.email' },
  ];

  it('puts listed sections first, in the listed order, keeping code order inside each', () => {
    expect(orderTexts(texts, ['home.hero', 'home.trust']).map((text) => text.key)).toEqual([
      'home.hero.title',
      'home.hero.subtitle',
      'home.trust.first',
      'home.contact.phone',
      'about.story.body',
      'home.contact.email',
    ]);
  });

  it('matches whole parts of a section name', () => {
    expect(orderTexts(texts, ['about', 'home.contact']).map((text) => text.key).slice(0, 3)).toEqual([
      'about.story.body',
      'home.contact.phone',
      'home.contact.email',
    ]);
    expect(orderTexts([{ key: 'home.heroCard.badge' }, { key: 'home.hero.title' }], ['home.hero']).map((t) => t.key))
      .toEqual(['home.hero.title', 'home.heroCard.badge']);
  });

  it('keeps code order without a setting', () => {
    expect(orderTexts(texts, undefined)).toBe(texts);
  });
});

describe('connect-content pull', () => {
  it('writes published texts', async () => {
    reply = { status: 200, body: { data: { texts: { 'home.hero.title': 'Edited' } } } };
    const { io: cli } = io({ CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme', SITE_LOCALE: 'ar' });

    expect(await run(['pull', '--out', 'src/connect-texts.json'], cli)).toBe(0);

    expect(received.url).toBe('/api/v1/public/sites/acme/content/texts?locale=ar');
    expect(JSON.parse(readFileSync(join(dir, 'src', 'connect-texts.json'), 'utf8')))
      .toEqual({ 'home.hero.title': 'Edited' });
  });

  it('keeps the build working when the API is down', async () => {
    reply = { status: 503, body: {} };
    const env = { CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme' };

    expect(await run(['pull', '--out', 'texts.json'], io(env).io)).toBe(0);
    expect(readFileSync(join(dir, 'texts.json'), 'utf8')).toBe('{}\n');

    writeFileSync(join(dir, 'texts.json'), '{"home.hero.title":"Earlier"}');
    expect(await run(['pull', '--out', 'texts.json'], io(env).io)).toBe(0);
    expect(readFileSync(join(dir, 'texts.json'), 'utf8')).toContain('Earlier');

    expect(await run(['pull', '--out', 'texts.json', '--required'], io(env).io)).toBe(1);
  });

  it('writes published images to their own file when asked', async () => {
    const photo = { url: 'https://api.example.com/media/a.webp', alt: 'Roses' };
    reply = { status: 200, body: { data: { texts: {}, images: { 'home.hero.photo': photo } } } };
    const env = { CONNECT_API_URL: apiUrl, CONNECT_SITE_KEY: 'acme' };

    expect(await run(['pull', '--out', 'texts.json', '--images-out', 'images.json'], io(env).io)).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, 'texts.json'), 'utf8'))).toEqual({});
    expect(JSON.parse(readFileSync(join(dir, 'images.json'), 'utf8'))).toEqual({ 'home.hero.photo': photo });

    reply = { status: 503, body: {} };
    expect(await run(['pull', '--out', 'texts.json', '--images-out', 'new.json'], io(env).io)).toBe(0);
    expect(readFileSync(join(dir, 'new.json'), 'utf8')).toBe('{}\n');
  });

  it('explains a missing API address in one clean sentence', async () => {
    const { io: cli, err } = io({ CONNECT_SITE_KEY: 'acme' });

    expect(await run(['pull', '--out', 'texts.json'], cli)).toBe(0);
    const text = err.join('\n');
    expect(text).toContain('set CONNECT_API_URL or pass apiUrl. Wrote an empty texts.json');
    expect(text).not.toContain('..');
  });
});
