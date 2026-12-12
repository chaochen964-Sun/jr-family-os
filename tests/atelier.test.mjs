import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, statSync } from 'node:fs';

const css = readFileSync(new URL('../app/atelier.css', import.meta.url), 'utf8');
const luminance = hex => {
  const rgb = hex.match(/[a-f\d]{2}/gi).map(c => parseInt(c, 16) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
};

test('atelier palette preserves readable navigation, controls, placeholders and selected dates', () => {
  for (const [text, bg] of [
    ['233455', 'fffcf2'], ['5f6471', 'f5f0dd'], ['686a70', 'fffcf2'],
    ['d4dff3', '182f68'], ['182f68', 'f1c64f'], ['ffffff', '284c97'],
    ['182f68', 'fff0b7'], ['cbd7ef', '233f77'], ['6c561e', 'fffcf2'],
  ]) {
    const values = [luminance(text), luminance(bg)].sort((a, b) => b - a);
    assert.ok((values[0] + .05) / (values[1] + .05) >= 4.5, `${text} on ${bg}`);
  }
  const border = luminance(css.match(/--control-border: #([a-f\d]{6})/)[1]);
  for (const surface of ['fffcf2', 'f5f0dd']) {
    assert.ok((luminance(surface) + .05) / (border + .05) >= 3, 'input boundaries remain discernible');
  }
  assert.match(css, /\[aria-invalid=true\] \{ border-color: #b01844; background: #fff1f4; \}/);
  assert.match(css, /input:not\(\[type=checkbox\]\):not\(\[type=radio\]\), textarea\)\[readonly\]/);
  assert.doesNotMatch(css, /\.content \.agenda-page button/);
  assert.match(css, /\.content \.event-strip h3 \{ color: #fff9e6; \}/);
});

test('art is locally served, decorative, bounded in size; responsive and keyboard rules remain', () => {
  const source = readFileSync(new URL('../app/dashboard.tsx', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8');
  assert.match(source, /className="atelier-painting" aria-hidden="true"/);
  assert.match(source, /src="\/jr-starry-wheatfields.jpg"[^>]*alt=""/);
  assert.ok(statSync(new URL('../public/jr-starry-wheatfields.jpg', import.meta.url)).size < 650_000);
  assert.ok(layout.indexOf('./atelier.css') > layout.indexOf('./interface.css'));
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /focus-visible/);
  assert.match(css, /\.app-shell > main \{ margin-left: 0; \}/);
  assert.doesNotMatch(css, /animation:|filter:.*blur|@import.*https/);
});
