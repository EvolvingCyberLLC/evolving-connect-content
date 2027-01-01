/**
 * Shows HTML from `tHtml()` inside a heading, paragraph or button without changing its layout:
 * `<h1><StyledText html={tHtml("home.hero.title", "Welcome")} /></h1>`. Works in server components.
 */
export function StyledText({ html }: { html: string }) {
  return <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: html }} />;
}
