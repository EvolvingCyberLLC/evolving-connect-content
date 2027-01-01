import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import {
  imageAddressProblem,
  keyProblem,
  MAX_ALT_LENGTH,
  MAX_HELP_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_TEXT_LENGTH,
  TEXT_TYPES,
  type FieldType,
  type TextType,
} from './keys.js';

/** Applied by the backend when no max is given; checked here so errors show up early. */
const DEFAULT_MAX: Record<TextType, number> = {
  text: 1_000,
  multiline: 5_000,
  rich: 20_000,
  url: 2_000,
  email: 254,
  phone: 40,
};

export interface FoundText {
  key: string;
  defaultValue: string;
  type: FieldType;
  /** Images only: the default image's description. */
  alt?: string;
  label?: string;
  help?: string;
  max?: number;
  file: string;
  line: number;
}

export interface ScanIssue {
  file: string;
  line: number;
  message: string;
}

export interface ScanResult {
  texts: FoundText[];
  /** Problems that must be fixed before syncing. */
  errors: ScanIssue[];
  /** Calls that look like t() but cannot be read, such as a key held in a variable. */
  warnings: ScanIssue[];
}

export interface ScanOptions {
  /** Function names to read. Defaults to ["t"]. */
  functions?: string[];
  /** Names of the function that returns styled HTML. Defaults to ["tHtml"]; use [] to read none. */
  htmlFunctions?: string[];
  /** Image function names to read. Defaults to ["img"]; use [] to read none. */
  imageFunctions?: string[];
}

export interface ScanFilesOptions extends ScanOptions {
  root: string;
  /** Folders under root to scan. Defaults to the usual source folders that exist. */
  include?: string[];
  /** Folder or file names to skip anywhere in the tree. */
  exclude?: string[];
}

export const DEFAULT_INCLUDE = ['src', 'app', 'pages', 'components', 'layouts', 'lib'];
export const DEFAULT_EXCLUDE = [
  'node_modules', 'dist', 'build', 'out', '.next', '.astro', '.open-next', '.wrangler',
  '.vercel', '.netlify', '.git', 'coverage',
];
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.astro', '.vue', '.svelte', '.mdx'];

class ParseError extends Error {}

class Reader {
  constructor(readonly source: string, public pos: number) {}

  peek(): string {
    return this.source[this.pos] ?? '';
  }

  /** Skips whitespace and comments. */
  skip(): void {
    for (;;) {
      const char = this.peek();
      if (char === ' ' || char === '\t' || char === '\n' || char === '\r') {
        this.pos++;
      } else if (this.source.startsWith('//', this.pos)) {
        const end = this.source.indexOf('\n', this.pos);
        this.pos = end === -1 ? this.source.length : end;
      } else if (this.source.startsWith('/*', this.pos)) {
        const end = this.source.indexOf('*/', this.pos + 2);
        if (end === -1) throw new ParseError('unclosed comment');
        this.pos = end + 2;
      } else {
        return;
      }
    }
  }

  isQuote(): boolean {
    const char = this.peek();
    return char === '"' || char === "'" || char === '`';
  }

  /** Reads one string literal, or several joined with +. */
  readText(what: string): string {
    if (!this.isQuote()) throw new ParseError(`${what} must be a string literal`);
    let value = this.readLiteral(what);
    for (;;) {
      const save = this.pos;
      this.skip();
      if (this.peek() !== '+') {
        this.pos = save;
        return value;
      }
      this.pos++;
      this.skip();
      if (!this.isQuote()) throw new ParseError(`${what} must be made only of string literals`);
      value += this.readLiteral(what);
    }
  }

  private readLiteral(what: string): string {
    const quote = this.peek();
    this.pos++;
    let value = '';
    for (;;) {
      const char = this.source[this.pos];
      if (char === undefined) throw new ParseError(`${what} is not closed`);
      if (char === quote) {
        this.pos++;
        return value;
      }
      if (quote === '`' && char === '$' && this.source[this.pos + 1] === '{') {
        throw new ParseError(`${what} cannot contain \${...}; use a fixed text`);
      }
      if ((char === '\n' || char === '\r') && quote !== '`') throw new ParseError(`${what} is not closed`);
      if (char === '\\') {
        value += this.readEscape();
        continue;
      }
      value += char;
      this.pos++;
    }
  }

  private readEscape(): string {
    const next = this.source[this.pos + 1];
    this.pos += 2;
    switch (next) {
      case 'n': return '\n';
      case 't': return '\t';
      case 'r': return '\r';
      case 'b': return '\b';
      case 'f': return '\f';
      case 'v': return '\v';
      case '0': return '\0';
      case '\n': return '';
      case '\r':
        if (this.source[this.pos] === '\n') this.pos++;
        return '';
      case 'x': {
        const hex = this.source.slice(this.pos, this.pos + 2);
        this.pos += 2;
        return String.fromCharCode(parseInt(hex, 16));
      }
      case 'u': {
        if (this.source[this.pos] === '{') {
          const end = this.source.indexOf('}', this.pos);
          const code = parseInt(this.source.slice(this.pos + 1, end), 16);
          this.pos = end + 1;
          return String.fromCodePoint(code);
        }
        const hex = this.source.slice(this.pos, this.pos + 4);
        this.pos += 4;
        return String.fromCharCode(parseInt(hex, 16));
      }
      case undefined: throw new ParseError('text is not closed');
      default: return next;
    }
  }

  readOptions(): Record<string, string | number> {
    this.pos++; // {
    const options: Record<string, string | number> = {};
    for (;;) {
      this.skip();
      if (this.peek() === '}') {
        this.pos++;
        return options;
      }
      const name = this.isQuote() ? this.readText('option name') : this.readIdentifier();
      this.skip();
      if (this.peek() !== ':') throw new ParseError(`option '${name}' needs a value`);
      this.pos++;
      this.skip();
      options[name] = this.isQuote() ? this.readText(`option '${name}'`) : this.readNumber(name);
      this.skip();
      if (this.peek() === ',') this.pos++;
      else if (this.peek() !== '}') throw new ParseError('options must be a plain object of literals');
    }
  }

  private readIdentifier(): string {
    const match = /^[A-Za-z_$][\w$]*/.exec(this.source.slice(this.pos, this.pos + 64));
    if (!match) throw new ParseError('options must be a plain object of literals');
    this.pos += match[0].length;
    return match[0];
  }

  private readNumber(name: string): number {
    const match = /^\d[\d_]*/.exec(this.source.slice(this.pos, this.pos + 16));
    if (!match) throw new ParseError(`option '${name}' must be a string or number literal`);
    this.pos += match[0].length;
    return Number(match[0].replace(/_/g, ''));
  }
}

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replaces a match with spaces, keeping line breaks so line numbers stay right. */
function blank(match: string): string {
  return match.replace(/[^\n]/g, ' ');
}

/**
 * Hides comments so examples and commented-out code are not registered. Only comments that
 * are unambiguous without a full parser are removed: JSX and HTML comments, and block or line
 * comments that start a line. A trailing `code // comment` is left alone, because finding it
 * safely would need to know where strings and JSX text start.
 */
export function stripComments(source: string): string {
  return source
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, blank)
    .replace(/^[ \t]*\/\/.*$/gm, blank);
}

/** Reads every t("key", "default", { ...options }) and img(...) call in one file's source. */
export function scanSource(rawSource: string, file: string, options: ScanOptions = {}): ScanResult {
  const source = stripComments(rawSource);
  const imageFunctions = new Set(options.imageFunctions ?? ['img']);
  const textFunctions = [...(options.functions ?? ['t']), ...(options.htmlFunctions ?? ['tHtml'])];
  const functions = [...textFunctions, ...imageFunctions];
  if (!functions.length) return { texts: [], errors: [], warnings: [] };
  const names = functions.map(escapeRegExp).join('|');
  const call = new RegExp(`(?<![\\w$.])(${names})\\s*\\(`, 'g');
  const result: ScanResult = { texts: [], errors: [], warnings: [] };
  let callsTextFunction = false;

  for (let match = call.exec(source); match; match = call.exec(source)) {
    const before = source.slice(Math.max(0, match.index - 12), match.index);
    if (/function\s+$/.test(before)) continue; // the definition, not a call
    const isImage = imageFunctions.has(match[1]);
    if (!isImage) callsTextFunction = true;
    const line = lineAt(source, match.index);
    const reader = new Reader(source, match.index + match[0].length);
    try {
      reader.skip();
      if (!reader.isQuote()) {
        if (reader.peek() !== ')') {
          result.warnings.push({ file, line, message: `key is not a string literal, so this ${isImage ? 'image' : 'text'} cannot be edited` });
        }
        continue;
      }
      const key = reader.readText('key');
      reader.skip();
      if (reader.peek() !== ',') throw new ParseError(`'${key}' needs a default ${isImage ? 'image address' : 'text'}`);
      reader.pos++;
      reader.skip();
      const defaultValue = reader.readText(`default ${isImage ? 'image address' : 'text'} of '${key}'`);
      reader.skip();
      let raw: Record<string, string | number> = {};
      if (reader.peek() === ',') {
        reader.pos++;
        reader.skip();
        if (reader.peek() === '{') {
          raw = reader.readOptions();
          reader.skip();
          if (reader.peek() === ',') {
            reader.pos++;
            reader.skip();
          }
        } else if (reader.peek() !== ')') {
          throw new ParseError(`options of '${key}' must be a plain object of literals`);
        }
      }
      if (reader.peek() !== ')') throw new ParseError(`unexpected text after '${key}'`);
      call.lastIndex = reader.pos;

      const found = isImage
        ? toFoundImage(key, defaultValue, raw, file, line)
        : toFoundText(key, defaultValue, raw, file, line);
      if (typeof found === 'string') result.errors.push({ file, line, message: found });
      else result.texts.push(found);
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      result.errors.push({ file, line, message: error.message });
    }
  }
  // A file that never calls the text function can name a parameter t safely.
  if (callsTextFunction) result.warnings.push(...shadowWarnings(source, file, textFunctions));
  return result;
}

const ARRAY_CALLBACKS = ['map', 'forEach', 'filter', 'find', 'findIndex', 'some', 'every', 'flatMap', 'reduce', 'sort'];

/**
 * Finds list callbacks whose parameter has the text function's name, such as
 * items.map((t) => t.title): inside it, t(...) is the item, and the page fails with
 * "t is not a function". Only list callbacks are checked, where this mistake is common and a
 * parameter named t is almost never the text function passed on purpose.
 */
function shadowWarnings(source: string, file: string, functions: string[]): ScanIssue[] {
  const names = functions.map(escapeRegExp).join('|');
  const methods = ARRAY_CALLBACKS.join('|');
  // .map(t => / .map((t) => / .map((t, index) => / .map(function (t) / .reduce((sum, t) =>
  const pattern = new RegExp(
    `\\.(?:${methods})\\s*\\(\\s*(?:function\\s*\\w*\\s*)?\\(?\\s*(?:[\\w$]+\\s*,\\s*)?(${names})\\s*[,)=:]`,
    'g',
  );
  const warnings: ScanIssue[] = [];
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    warnings.push({
      file,
      line: lineAt(source, match.index),
      message: `a list callback names its parameter '${match[1]}', which hides the text function: `
        + `${match[1]}(...) inside it fails with "${match[1]} is not a function". Rename the parameter, for example to item`,
    });
  }
  return warnings;
}

function labelOrHelpProblem(label: unknown, help: unknown): string | null {
  if (label !== undefined && (typeof label !== 'string' || label.trim().length > MAX_LABEL_LENGTH)) {
    return `label must be text of at most ${MAX_LABEL_LENGTH} characters`;
  }
  if (help !== undefined && (typeof help !== 'string' || help.trim().length > MAX_HELP_LENGTH)) {
    return `help must be text of at most ${MAX_HELP_LENGTH} characters`;
  }
  return null;
}

function toFoundImage(
  key: string,
  defaultValue: string,
  raw: Record<string, string | number>,
  file: string,
  line: number,
): FoundText | string {
  const problem = keyProblem(key) ?? imageAddressProblem(defaultValue);
  if (problem) return `'${key}': ${problem}`;
  for (const name of Object.keys(raw)) {
    if (!['alt', 'label', 'help'].includes(name)) {
      return `'${key}': unknown image option '${name}' (use alt, label or help)`;
    }
  }
  const { alt, label, help } = raw;
  if (typeof alt !== 'string' || alt.length > MAX_ALT_LENGTH) {
    return `'${key}': an image needs { alt: "..." } of at most ${MAX_ALT_LENGTH} characters; use alt: "" for a decorative image`;
  }
  const hintProblem = labelOrHelpProblem(label, help);
  if (hintProblem) return `'${key}': ${hintProblem}`;
  return {
    key,
    defaultValue,
    type: 'image',
    alt,
    ...(label !== undefined ? { label: label as string } : {}),
    ...(help !== undefined ? { help: help as string } : {}),
    file,
    line,
  };
}

function toFoundText(
  key: string,
  defaultValue: string,
  raw: Record<string, string | number>,
  file: string,
  line: number,
): FoundText | string {
  const problem = keyProblem(key);
  if (problem) return `'${key}': ${problem}`;
  for (const name of Object.keys(raw)) {
    if (!['type', 'label', 'help', 'max'].includes(name)) {
      return `'${key}': unknown option '${name}' (use type, label, help or max)`;
    }
  }
  const type = raw.type ?? 'text';
  if (typeof type !== 'string' || !(type in TEXT_TYPES)) {
    return `'${key}': type must be one of ${Object.keys(TEXT_TYPES).join(', ')}`;
  }
  const label = raw.label;
  const help = raw.help;
  const max = raw.max;
  const hintProblem = labelOrHelpProblem(label, help);
  if (hintProblem) return `'${key}': ${hintProblem}`;
  if (max !== undefined && (typeof max !== 'number' || max < 1 || max > MAX_TEXT_LENGTH)) {
    return `'${key}': max must be a number from 1 to ${MAX_TEXT_LENGTH}`;
  }
  const limit = (max as number | undefined) ?? DEFAULT_MAX[type as TextType];
  if (defaultValue.length > limit) {
    return `'${key}': default text has ${defaultValue.length} characters, more than its max of ${limit}`;
  }
  return {
    key,
    defaultValue,
    type: type as TextType,
    ...(label !== undefined ? { label: label as string } : {}),
    ...(help !== undefined ? { help: help as string } : {}),
    ...(max !== undefined ? { max: max as number } : {}),
    file,
    line,
  };
}

/**
 * Joins the texts of several files. The same key may appear in many places, but only
 * with the same default text and options.
 */
export function mergeResults(results: ScanResult[]): ScanResult {
  const merged: ScanResult = { texts: [], errors: [], warnings: [] };
  const byKey = new Map<string, FoundText>();
  for (const result of results) {
    merged.errors.push(...result.errors);
    merged.warnings.push(...result.warnings);
    for (const text of result.texts) {
      const first = byKey.get(text.key);
      if (!first) {
        byKey.set(text.key, text);
        merged.texts.push(text);
      } else if (!sameText(first, text)) {
        merged.errors.push({
          file: text.file,
          line: text.line,
          message: `'${text.key}' is also used in ${first.file}:${first.line} with a different default text or options`,
        });
      }
    }
  }
  return merged;
}

function sameText(a: FoundText, b: FoundText): boolean {
  return a.defaultValue === b.defaultValue
    && a.type === b.type
    && a.alt === b.alt
    && a.label === b.label
    && a.help === b.help
    && a.max === b.max;
}

function walk(dir: string, exclude: Set<string>, files: string[]): void {
  for (const name of readdirSync(dir).sort()) {
    if (exclude.has(name)) continue;
    const path = join(dir, name);
    const stats = statSync(path);
    if (stats.isDirectory()) walk(path, exclude, files);
    else if (EXTENSIONS.some((ext) => name.endsWith(ext)) && !name.endsWith('.d.ts')) files.push(path);
  }
}

/** Scans the website's source folders. File paths in the result are relative to root. */
export function scanFiles(options: ScanFilesOptions): ScanResult {
  const include = options.include ?? DEFAULT_INCLUDE;
  const exclude = new Set([...DEFAULT_EXCLUDE, ...(options.exclude ?? [])]);
  const files: string[] = [];
  for (const folder of include) {
    const path = join(options.root, folder);
    let isDir = false;
    try {
      isDir = statSync(path).isDirectory();
    } catch {
      continue;
    }
    if (isDir) walk(path, exclude, files);
  }
  return mergeResults(files.map((path) => {
    const file = relative(options.root, path).split(sep).join('/');
    return scanSource(readFileSync(path, 'utf8'), file, options);
  }));
}
