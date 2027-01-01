import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fetchPublished } from './index.js';
import { FIELD_TYPES, HIDEABLE_SECTIONS, keyProblem } from './keys.js';
import { scanFiles, type ScanIssue, type ScanResult } from './scan.js';

const HELP = `connect-content: editable website texts from Evolving Connect

Usage:
  connect-content scan                 List every t() text and img() image in the code and check them
  connect-content sync [--required]    Register them with Evolving Connect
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
  --images-out <file>  pull: also write the published images here
  --formatted-out <file>  pull: also write the styling of the texts here

Environment:
  CONNECT_CONTENT_SYNC_TOKEN   Sync token from the dashboard (sync only; keep it secret)

  CONNECT_API_URL, CONNECT_SITE_KEY  Also read as VITE_EVOLVING_API_URL / VITE_EVOLVING_SITE_KEY

Config (optional): connect-content.config.json in the website folder
  { "apiUrl": "https://api.example.com", "siteKey": "main-website",
    "include": ["src"], "exclude": ["stories"], "functions": ["t"],
    "htmlFunctions": ["tHtml"], "imageFunctions": ["img"],
    "hideBuiltInSections": ["hero"],
    "copyBuiltInValues": { "hero.subtitle": "home.hero.subtitle" },
    "renamedKeys": { "home.contact.email": "shared.contact.email" },
    "rebuildOnPublish": false }
`;

interface Config {
  include?: string[];
  exclude?: string[];
  functions?: string[];
  htmlFunctions?: string[];
  imageFunctions?: string[];
  /** Used when no flag or environment variable gives one. Not secret, so safe to commit. */
  apiUrl?: string;
  siteKey?: string;
  locale?: string;
  /** Built-in sections this website's code replaced; editors no longer see them. */
  hideBuiltInSections?: string[];
  /** Built-in field to the key that replaces it, such as "hero.subtitle": "home.hero.subtitle". */
  copyBuiltInValues?: Record<string, string>;
  /**
   * Sections in the order editors should see them, such as ["home.hero", "home.about"]. An
   * entry also matches the sections below it ("home" matches "home.hero"). Sections not listed
   * follow in the order they appear in the code.
   */
  sectionOrder?: string[];
  /**
   * Keys the code renamed or moved, old key to new key. The wording editors gave the old key is
   * copied into the new key as a draft, once, so it is not lost.
   */
  renamedKeys?: Record<string, string>;
  /**
   * False when the website shows published texts without a rebuild (it reads them in the browser
   * or on the server). Publishing texts then does not use one of the website's daily deploys.
   */
  rebuildOnPublish?: boolean;
}

const NOTHING_SENT = '\nNothing was sent. Fix the problems above, then build again.';

/** Problems with renamedKeys, checked before anything is sent. */
export function renamedKeysProblems(renames: unknown, codeKeys: Set<string>): string[] {
  if (!renames || typeof renames !== 'object' || Array.isArray(renames)) {
    return ['renamedKeys must be an object such as { "home.contact.email": "shared.contact.email" }'];
  }
  const problems: string[] = [];
  const targets = new Set<string>();
  for (const [from, to] of Object.entries(renames as Record<string, unknown>)) {
    const problem = keyProblem(from);
    if (problem) {
      problems.push(`'${from}': ${problem}`);
      continue;
    }
    if (codeKeys.has(from)) problems.push(`'${from}' is still used in the code, so it was not renamed`);
    if (typeof to !== 'string' || !codeKeys.has(to)) {
      problems.push(`'${from}' is renamed to '${String(to)}', which is not a t() text or img() image in the code`);
    } else if (targets.has(to)) {
      problems.push(`more than one key is renamed to '${to}'`);
    } else {
      targets.add(to);
    }
  }
  return problems;
}

function sectionOf(key: string): string {
  return key.slice(0, key.lastIndexOf('.'));
}

/** Sorts texts by the configured section order, keeping code order otherwise. */
export function orderTexts<T extends { key: string }>(texts: T[], sectionOrder: string[] | undefined): T[] {
  if (!sectionOrder?.length) return texts;
  const rank = (key: string) => {
    const section = sectionOf(key);
    const index = sectionOrder.findIndex((entry) => section === entry || section.startsWith(`${entry}.`));
    return index === -1 ? sectionOrder.length : index;
  };
  return texts
    .map((text, position) => ({ text, position, rank: rank(text.key) }))
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map(({ text }) => text);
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
        'images-out': { type: 'string' },
        'formatted-out': { type: 'string' },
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
      case 'pull': return await pull(root, apiUrl, siteKey, locale, values.out, values['images-out'], values['formatted-out'], values.required, io);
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
  return scanFiles({ root, include: config.include, exclude: config.exclude, functions: config.functions, htmlFunctions: config.htmlFunctions, imageFunctions: config.imageFunctions });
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
  const images = result.texts.filter((text) => text.type === 'image').length;
  io.log(`\n${result.texts.length - images} text(s)${images ? ` and ${images} image(s)` : ''} found.`);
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
    io.error(NOTHING_SENT);
    return 1;
  }
  if (!result.texts.length) {
    io.log('No t() texts or img() images found; nothing to sync.');
    return 0;
  }

  const config = readConfig(root);
  const hidden = config.hideBuiltInSections;
  if (hidden !== undefined) {
    const unknown = Array.isArray(hidden)
      ? hidden.filter((name) => !(HIDEABLE_SECTIONS as readonly string[]).includes(name))
      : ['(not a list)'];
    if (unknown.length) {
      io.error(
        `connect-content.config.json: hideBuiltInSections cannot contain ${unknown.join(', ')}. `
          + `Use any of: ${HIDEABLE_SECTIONS.join(', ')}.`,
      );
      io.error(NOTHING_SENT);
      return 1;
    }
  }

  const copies = config.copyBuiltInValues;
  if (copies !== undefined) {
    const problems: string[] = [];
    if (!copies || typeof copies !== 'object' || Array.isArray(copies)) {
      problems.push('copyBuiltInValues must be an object such as { "hero.subtitle": "home.hero.subtitle" }');
    } else {
      const keys = new Set(result.texts.map((text) => text.key));
      for (const [source, target] of Object.entries(copies)) {
        const [section, field, ...rest] = source.split('.');
        if (!section || !field || rest.length) {
          problems.push(`'${source}' must be a built-in section and field, like hero.subtitle`);
        } else if (!Array.isArray(hidden) || !hidden.includes(section)) {
          problems.push(`'${source}': add '${section}' to hideBuiltInSections to copy from it`);
        }
        if (typeof target !== 'string' || !keys.has(target)) {
          problems.push(`'${source}' copies to '${String(target)}', which is not a t() text or img() image in the code`);
        }
      }
    }
    if (problems.length) {
      io.error(`connect-content.config.json: ${problems.length} problem(s) in copyBuiltInValues:`);
      for (const problem of problems) io.error(`  ${problem}`);
      io.error(NOTHING_SENT);
      return 1;
    }
  }

  const order = config.sectionOrder;
  if (order !== undefined && (!Array.isArray(order) || order.some((entry) => typeof entry !== 'string' || !entry))) {
    io.error('connect-content.config.json: sectionOrder must be a list of section names, such as ["home.hero", "home.about"].');
    io.error(NOTHING_SENT);
    return 1;
  }

  const renames = config.renamedKeys;
  if (renames !== undefined) {
    const problems = renamedKeysProblems(renames, new Set(result.texts.map((text) => text.key)));
    if (problems.length) {
      io.error(`connect-content.config.json: ${problems.length} problem(s) in renamedKeys:`);
      for (const problem of problems) io.error(`  ${problem}`);
      io.error(NOTHING_SENT);
      return 1;
    }
  }

  const rebuild = config.rebuildOnPublish;
  if (rebuild !== undefined && typeof rebuild !== 'boolean') {
    io.error('connect-content.config.json: rebuildOnPublish must be true or false.');
    io.error(NOTHING_SENT);
    return 1;
  }

  const body = {
    keys: orderTexts(result.texts, order).map((text) => ({
      key: text.key,
      type: FIELD_TYPES[text.type],
      label: text.label,
      helpText: text.help,
      maxLength: text.max,
      defaultValue: text.defaultValue,
    })),
    // Only sent when configured, so removing the setting never un-hides sections by accident.
    ...(hidden !== undefined ? { hiddenSections: [...new Set(hidden)] } : {}),
    ...(copies !== undefined ? { builtInCopies: copies } : {}),
    ...(renames !== undefined ? { renamedKeys: renames } : {}),
    ...(rebuild !== undefined ? { rebuildOnPublish: rebuild } : {}),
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
    data?: Record<string, unknown>;
  };
  if (!response.ok) {
    // An invalid token or invalid keys is always an error: retrying will not help.
    io.error(`Sync failed (${response.status}): ${payload.message ?? response.statusText}`);
    return 1;
  }
  const d = (payload.data ?? {}) as Record<string, unknown>;
  io.log(
    `Synced ${d.active ?? body.keys.length} text(s): ${d.added ?? 0} added, ${d.updated ?? 0} updated, `
      + `${d.reactivated ?? 0} back in use, ${d.markedUnused ?? 0} no longer used.`,
  );
  if (Array.isArray(d.hiddenSections) && d.hiddenSections.length) {
    io.log(`Hidden from editors: ${d.hiddenSections.join(', ')}.`);
  }
  if (typeof d.copiedValues === 'number' && d.copiedValues > 0) {
    io.log(`Copied ${d.copiedValues} published value(s) from hidden sections into drafts. Review and publish them in the dashboard.`);
  }
  if (Array.isArray(d.skippedCopies)) {
    for (const skipped of d.skippedCopies) io.error(`warning not copied: ${skipped}`);
  }
  if (typeof d.renamedValues === 'number' && d.renamedValues > 0) {
    io.log(`Copied ${d.renamedValues} text(s) from renamed keys into drafts. Review and publish them in the dashboard.`);
  }
  if (Array.isArray(d.skippedRenames)) {
    for (const skipped of d.skippedRenames) io.error(`warning not copied: ${skipped}`);
  }
  if (Array.isArray(d.unusedWithPublishedValues) && d.unusedWithPublishedValues.length) {
    const keys = d.unusedWithPublishedValues as string[];
    io.error(
      `warning ${keys.length} text(s) removed from the code still have published wording, which the website `
        + `no longer shows: ${keys.join(', ')}.`,
    );
    io.error(
      '  If a key was renamed or moved, list it in renamedKeys in connect-content.config.json, for example '
        + `{ "renamedKeys": { "${keys[0]}": "<new key>" } }, and build again to copy its wording.`,
    );
  }
  if (d.rebuildOnPublish === false) {
    io.log('Publishing texts does not rebuild the website (rebuildOnPublish: false).');
  }
  return 0;
}

async function pull(
  root: string,
  apiUrl: string | undefined,
  siteKey: string | undefined,
  locale: string | undefined,
  out: string | undefined,
  imagesOut: string | undefined,
  formattedOut: string | undefined,
  required: boolean,
  io: Io,
): Promise<number> {
  if (!out) {
    io.error('pull needs --out <file>, for example --out src/connect-texts.json');
    return 2;
  }
  const save = (file: string, value: object) => {
    const path = resolve(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  };
  try {
    const { texts, formatted, images } = await fetchPublished({ apiUrl, siteKey, locale, timeoutMs: 15_000 });
    save(out, texts);
    io.log(`Saved ${Object.keys(texts).length} published text(s) to ${out}.`);
    if (imagesOut) {
      save(imagesOut, images);
      io.log(`Saved ${Object.keys(images).length} published image(s) to ${imagesOut}.`);
    }
    if (formattedOut) {
      save(formattedOut, formatted);
      io.log(`Saved the styling of ${Object.keys(formatted).length} text(s) to ${formattedOut}.`);
    }
    return 0;
  } catch (error) {
    const message = `Could not load published texts: ${(error as Error).message.replace(/\.+$/, '')}`;
    if (required) {
      io.error(message);
      return 1;
    }
    for (const [file, what] of [[out, 'texts'], [imagesOut, 'images'], [formattedOut, 'styles']]) {
      if (!file) continue;
      if (existsSync(resolve(root, file))) {
        io.error(`warning ${message}. Keeping the existing ${file}.`);
      } else {
        save(file, {});
        io.error(`warning ${message}. Wrote an empty ${file}, so the default ${what} are shown.`);
      }
    }
    return 0;
  }
}
