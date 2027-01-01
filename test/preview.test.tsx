// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTHtml } from '../src/index.js';
import { ContentProvider, StyledText, useImg, useT, useTHtml } from '../src/react.js';
import { startPreview } from '../src/preview.js';

const dashboard = { postMessage: vi.fn() };
const DASHBOARD = 'https://evolvingconnect.com';

function send(data: object, origin = DASHBOARD, source: unknown = dashboard) {
  const event = new Event('message');
  Object.assign(event, { data: { type: 'connect-preview:texts', ...data }, origin, source });
  window.dispatchEvent(event);
}

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, 'parent', { value: dashboard, configurable: true });
});
beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => send({ texts: {} }));

describe('live preview of a page', () => {
  it('says once that the page is ready, without content', () => {
    startPreview();
    startPreview();
    expect(dashboard.postMessage.mock.calls).toEqual([[{ type: 'connect-preview:ready' }, '*']]);
  });

  it('shows edited texts and photos, and the published ones when they are emptied', () => {
    document.body.innerHTML = `<h1>${createTHtml({})('home.hero.title', 'Published')}</h1><p>Other</p>`
      + '<img data-connect-photo="home.hero.photo" src="/old.webp" srcset="/old-2x.webp 2x" alt="Old">';
    send({ texts: { 'home.hero.title': '<strong>New</strong>' }, images: { 'home.hero.photo': { url: 'https://x.example/new.webp', alt: 'New' } } });
    const title = document.querySelector('h1')!;
    const photo = document.querySelector('img')!;
    expect(title.textContent).toBe('New');
    expect(title.querySelector('strong')).not.toBeNull();
    expect([photo.getAttribute('src'), photo.getAttribute('srcset'), photo.getAttribute('alt')]).toEqual(['https://x.example/new.webp', null, 'New']);
    send({ texts: {} });
    expect(title.textContent).toBe('Published');
    expect([photo.getAttribute('src'), photo.getAttribute('srcset'), photo.getAttribute('alt')]).toEqual(['/old.webp', '/old-2x.webp 2x', 'Old']);
    expect(document.querySelector('p')!.textContent).toBe('Other');
  });

  it('ignores other senders', () => {
    document.body.innerHTML = `<h1>${createTHtml({})('home.hero.title', 'Published')}</h1>`;
    const texts = { 'home.hero.title': 'Hacked' };
    send({ texts }, 'https://evil.example');
    send({ texts }, 'https://evolvingconnect.com.evil.example');
    send({ texts }, 'null');
    send({ texts }, DASHBOARD, window);
    expect(document.querySelector('h1')!.textContent).toBe('Published');
  });

  it('never lets a message add code, unsafe links or unsafe photos', () => {
    document.body.innerHTML = `<h1>${createTHtml({})('home.hero.title', '')}</h1><img data-connect-photo="a.b.c" src="/old.webp" alt="">`;
    send({
      texts: { 'home.hero.title': '<img src=x onerror=alert(1)><script>alert(1)</script><a href="javascript:alert(1)" onclick="x()">a</a><span style="position:fixed;color:red">b</span>' },
      images: { 'a.b.c': { url: 'javascript:alert(1)' } },
    });
    const html = document.querySelector('h1')!.innerHTML;
    expect(html).not.toMatch(/img|script|onclick|onerror|href|position/);
    expect(html).toContain('color');
    expect(document.querySelector('img')!.getAttribute('src')).toBe('/old.webp');
  });
});

describe('ContentProvider', () => {
  function Page() {
    const t = useT();
    const tHtml = useTHtml();
    const photo = useImg()('home.hero.photo', '/old.webp', { alt: 'Old' });
    return (
      <>
        <h1><StyledText html={tHtml('home.hero.title', 'Title')} /></h1>
        <h2>{t('home.hero.subtitle', 'Subtitle')}</h2>
        <div dangerouslySetInnerHTML={{ __html: t('home.hero.body', '<p>Body</p>', { type: 'rich' }) }} />
        <img src={photo.url} alt={photo.alt} data-connect-photo={photo.key} />
      </>
    );
  }

  it('previews texts, styled texts, rich texts and photos without changes to the page', async () => {
    const box = document.createElement('div');
    document.body.append(box);
    const root = createRoot(box);
    await act(async () => root.render(
      <ContentProvider texts={{ 'home.hero.title': 'Live' }} formatted={{ 'home.hero.title': '<em>Live</em>' }}><Page /></ContentProvider>,
    ));
    const read = () => ['h1', 'h2', 'div div'].map((name) => box.ownerDocument.querySelector(name)!.textContent);
    expect(read()).toEqual(['Live', 'Subtitle', 'Body']);
    expect(box.querySelector('h1 em')).not.toBeNull();
    await act(async () => send({
      texts: { 'home.hero.title': '<strong>A</strong>', 'home.hero.subtitle': '<u>B</u> &amp; C', 'home.hero.body': '<p>D <b>E</b></p>' },
      images: { 'home.hero.photo': { url: 'https://x.example/n.webp', alt: 'N' } },
    }));
    expect(read()).toEqual(['A', 'B & C', 'D E']);
    expect(box.querySelector('div b')).not.toBeNull();
    expect(box.querySelector('img')!.getAttribute('src')).toBe('https://x.example/n.webp');
    await act(async () => send({ texts: {} }));
    expect(read()).toEqual(['Live', 'Subtitle', 'Body']);
    expect(box.querySelector('img')!.getAttribute('src')).toBe('/old.webp');
    await act(async () => root.unmount());
  });
});
