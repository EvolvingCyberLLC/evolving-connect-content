/**
 * Large sizes are chosen for a computer screen; on phones they shrink with the screen.
 * Applying it twice changes nothing.
 */
export function fitSizes(html: string): string {
  return html.replace(/font-size:\s*(\d+)px/g, (size, pixels) =>
    Number(pixels) < 40 ? size : `font-size:min(${pixels}px, 12vw)`);
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Plain words as HTML: nothing in them can become a tag. Line breaks are kept. */
export function escapeText(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ESCAPES[char]).replace(/\r?\n/g, '<br>');
}

/** Comments around a text tell the live preview where it is on the page. */
export function marked(key: string, html: string): string {
  return `<!--connect:${key}-->${html}<!--/connect-->`;
}
