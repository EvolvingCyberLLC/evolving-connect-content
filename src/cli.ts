import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fetchTexts } from './index.js';
import { TEXT_TYPES } from './keys.js';
import { scanFiles, type ScanIssue, type ScanResult } from './scan.js';

const HELP = `connect-content: editable website texts from Evolving Connect

Usage:
  connect-content scan                 List every t() text in the code and check it
  connect-content sync [--required]    Register the texts with Evolving Connect
  connect-content pull --out <file>    Save published texts as JSON for static builds

Options:
  --root <dir>       Website folder (default: current folder)
  --api-url <url>    Evolving Connect API (default: CONNECT_API_URL)
  --site-key <key>   Website site key (default: CONNECT_SITE_KEY)
  --locale <tag>     Language for pull (default: SITE_LOCALE)
  --required         Fail instead of warning when Evolving Connect is unreachable
                     or the sync token is missing
  --dry-run          sync: show what would be sent without sending it
  --out <file>       pull: where to write the texts

Environment:
  CONNECT_CONTENT_SYNC_TOKEN   Sync token from the dashboard (sync only; keep it secret)

  CONNECT_API_URL, CONNECT_SITE_KEY  Also read as VITE_EVOLVING_API_URL / VITE_EVOLVING_SITE_KEY

Config (optional): connect-content.config.json in the website folder
  { "apiUrl": "https://api.example.com", "siteKey": "main-website",
    "include": ["src"], "exclude": ["stories"], "functions": ["t"] }
`;

interface Config {
  include?: string[];
  exclude?: string[];
  functions?: string[];
  /** Used when no flag or environment variable gives one. Not secret, so safe to commit. */
  apiUrl?: string;
  siteKey?: string;
  locale?: string;
}

interface Io {
  log: (message: string) => void;
  error: (message: string) => void;
  env: Record<string, string | undefined>;
  cwd: string;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

function readConfig(root: string): Config {
  const path = resolve(root, 'connect-content.config.json');
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Config;
  } catch (error) {
    throw new Error(`connect-content.config.json is not valid JSON: ${(error as Error).message}`);
  }
}

function formatIssue(issue: ScanIssue): string {
  return `  ${issue.file}:${issue.line}  ${issue.message}`;
}

function report(result: ScanResult, io: Io): void {
  for (const warning of result.warnings) io.error(`warning ${formatIssue(warning).trim()}`);
  if (result.errors.length) {
    io.error(`\n${result.errors.length} problem(s) to fix:`);
    for (const issue of result.errors) io.error(formatIssue(issue));
  }
}

function clean(value: string | undefined): string | undefined {
  return value && value.trim() ? value.trim() : undefined;
}

/** Runs the CLI. Returns the exit code instead of exiting, so it can be tested. */
export async function run(argv: string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        root: { type: 'string' },
        'api-url': { type: 'string' },
        'site-key': { type: 'string' },
        locale: { type: 'string' },
        out: { type: 'string' },
        required: { type: 'boolean', default: false },
        'dry-run': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    io.error((error as Error).message);
    io.error(HELP);
    return 2;
  }
  const { values, positionals } = parsed;
  const command = positionals[0];
  if (values.help || !command) {
    io.log(HELP);
    return command || values.help ? 0 : 2;
  }

  const root = resolve(io.cwd, values.root ?? '.');

  try {
    const config = readConfig(root);
    // Flag, then our own variables, then the names Evolving Connect website templates use,
    // then the config file, so a website never has to set the same value twice.
    const apiUrl = clean(values['api-url'])
      ?? clean(io.env.CONNECT_API_URL)
      ?? clean(io.env.VITE_EVOLVING_API_URL)
      ?? clean(io.env.VITE_API_BASE_URL)
      ?? clean(config.apiUrl);
    const siteKey = clean(values['site-key'])
      ?? clean(io.env.CONNECT_SITE_KEY)
      ?? clean(io.env.VITE_EVOLVING_SITE_KEY)
      ?? clean(config.siteKey);
    const locale = clean(values.locale) ?? clean(io.env.SITE_LOCALE) ?? clean(config.locale);

    switch (command) {
      case 'scan': return scan(root, io);
      case 'sync': return await sync(root, apiUrl, siteKey, values.required, values['dry-run'], io);
      case 'pull': return await pull(root, apiUrl, siteKey, locale, values.out, values.required, io);
      default:
        io.error(`Unknown command '${command}'.\n`);
        io.error(HELP);
        return 2;
    }
  } catch (error) {
    if (error instanceof Exit) return error.code;
    io.error(`connect-content: ${(error as Error).message}`);
    return 1;
  }
}

function scanRoot(root: string): ScanResult {
  const config = readConfig(root);
  return scanFiles({ root, include: config.include, exclude: config.exclude, functions: config.functions });
}

function scan(root: string, io: Io): number {
  const result = scanRoot(root);
  for (const text of result.texts) {
    const extra = [text.type !== 'text' ? text.type : null, text.max ? `max ${text.max}` : null]
      .filter(Boolean)
      .join(', ');
    io.log(`${text.key}${extra ? ` (${extra})` : ''}  ${text.file}:${text.line}`);
  }
  report(result, io);
  io.log(`\n${result.texts.length} text(s) found.`);
  return result.errors.length ? 1 : 0;
}

async function sync(
  root: string,
  apiUrl: string | undefined,
  siteKey: string | undefined,
  required: boolean,
  dryRun: boolean,
  io: Io,
): Promise<number> {
  const result = scanRoot(root);
  report(result, io);
  if (result.errors.length) {
    io.error('\nNothing was sent. Fix the problems above, then build again.');
    return 1;
  }
  if (!result.texts.length) {
    io.log('No t() texts found; nothing to sync.');
    return 0;
  }

  const body = {
    keys: result.texts.map((text) => ({
      key: text.key,
      type: TEXT_TYPES[text.type],
      label: text.label,
      helpText: text.help,
      maxLength: text.max,
      defaultValue: text.defaultValue,
    })),
  };
  if (dryRun) {
    io.log(JSON.stringify(body, null, 2));
    io.log(`\nDry run: ${body.keys.length} text(s) would be synced.`);
    return 0;
  }

  const token = clean(io.env.CONNECT_CONTENT_SYNC_TOKEN);
  const missing = [
    !apiUrl && 'CONNECT_API_URL',
    !siteKey && 'CONNECT_SITE_KEY',
    !token && 'CONNECT_CONTENT_SYNC_TOKEN',
  ].filter(Boolean);
  if (missing.length) {
    const message = `Skipping sync: ${missing.join(', ')} not set.`;
    if (required) {
      io.error(message);
      return 1;
    }
    io.log(`${message} ${result.texts.length} text(s) checked locally.`);
    return 0;
  }

  const url = `${apiUrl!.replace(/\/+$/, '')}/api/v1/integrations/sites/${encodeURIComponent(siteKey!)}/content/keys`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Content-Sync-Token': token!,
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const message = `Could not reach Evolving Connect at ${apiUrl}: ${(error as Error).message}`;
    if (required) {
      io.error(message);
      return 1;
    }
    io.error(`warning ${message}. Texts were not synced.`);
    return 0;
  }

  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    data?: Record<string, number | string>;
  };
  if (!response.ok) {
    // An invalid token or invalid keys is always an error: retrying will not help.
    io.error(`Sync failed (${response.status}): ${payload.message ?? response.statusText}`);
    return 1;
  }
  const d = payload.data ?? {};
  io.log(
    `Synced ${d.active ?? body.keys.length} text(s): ${d.added ?? 0} added, ${d.updated ?? 0} updated, `
      + `${d.reactivated ?? 0} back in use, ${d.markedUnused ?? 0} no longer used.`,
  );
  return 0;
}

async function pull(
  root: string,
  apiUrl: string | undefined,
  siteKey: string | undefined,
  locale: string | undefined,
  out: string | undefined,
  required: boolean,
  io: Io,
): Promise<number> {
  if (!out) {
    io.error('pull needs --out <file>, for example --out src/connect-texts.json');
    return 2;
  }
  const path = resolve(root, out);
  try {
    const texts = await fetchTexts({ apiUrl, siteKey, locale, timeoutMs: 15_000 });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(texts, null, 2)}\n`);
    io.log(`Saved ${Object.keys(texts).length} published text(s) to ${out}.`);
    return 0;
  } catch (error) {
    const message = `Could not load published texts: ${(error as Error).message}`;
    if (required) {
      io.error(message);
      return 1;
    }
    if (existsSync(path)) {
      io.error(`warning ${message}. Keeping the existing ${out}.`);
    } else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, '{}\n');
      io.error(`warning ${message}. Wrote an empty ${out}, so the default texts are shown.`);
    }
    return 0;
  }
}
