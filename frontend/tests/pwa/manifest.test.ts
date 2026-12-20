/**
 * PWA manifest test — verifies the generated ``dist/manifest.webmanifest``
 * has the fields required by an installable PWA and that they match
 * the values we declared in ``vite.config.ts``.
 *
 * This runs against the BUILD OUTPUT, and an absent build fails it rather
 * than skipping it. The previous shape was ``describe.skipIf(!hasBuild)``
 * over ``readFileSync(MANIFEST) : '{}'``, which meant an unbuilt tree
 * parsed an empty object, asserted nothing, and reported green - a result
 * indistinguishable from a manifest that carries every field. ``dist/`` is
 * gitignored and nothing in this suite builds it, so that was the ordinary
 * state of this file, not a corner case.
 *
 * See service-worker.test.ts for who pays the build these tests need.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIST = resolve(__dirname, '..', '..', 'dist');
const MANIFEST = resolve(DIST, 'manifest.webmanifest');

let cached: Record<string, unknown> | null = null;

function manifestJson(): Record<string, unknown> {
  if (cached === null) {
    if (!existsSync(MANIFEST)) {
      throw new Error(
        `No build output to inspect: ${MANIFEST} does not exist.\n` +
          'These tests read the build output, so run `npm run build` in frontend/ ' +
          'before them. This is a failure rather than a skip on purpose: a ' +
          'build-output test that skips itself reports green without having read ' +
          'anything, and nobody can tell that apart from a clean result.',
      );
    }
    cached = JSON.parse(readFileSync(MANIFEST, 'utf-8')) as Record<string, unknown>;
  }
  return cached;
}

describe('PWA manifest', () => {
  it('has the GFD QSM identity used by installed launchers', () => {
    const manifest = manifestJson();
    expect(manifest.name).toBe('GFD QSM');
    expect(manifest.short_name).toBe('GFD QSM');
    expect(typeof manifest.description).toBe('string');
  });

  it('sets the application theme palette', () => {
    const manifest = manifestJson();
    expect(manifest.theme_color).toBe('#2987F8');
    expect(manifest.background_color).toBe('#F0EEEB');
  });

  it('declares display=standalone and a scope that resolves to the app root', () => {
    const manifest = manifestJson();
    expect(manifest.display).toBe('standalone');
    // Relative on purpose so the same manifest works under /demo; resolved against its own URL.
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    for (const base of ['https://example.test/manifest.webmanifest', 'https://example.test/demo/manifest.webmanifest']) {
      const root = new URL('.', base).href;
      expect(new URL(manifest.start_url as string, base).href).toBe(root);
      expect(new URL(manifest.scope as string, base).href).toBe(root);
    }
  });

  it('links the built application shell to the generated manifest', () => {
    const html = readFileSync(resolve(DIST, 'index.html'), 'utf-8');
    const shell = new DOMParser().parseFromString(html, 'text/html');
    const manifestHref = shell.querySelector('link[rel="manifest"]')?.getAttribute('href');
    expect(manifestHref).toBeTruthy();
    expect(new URL(manifestHref!, 'https://example.test/').pathname).toBe('/manifest.webmanifest');
  });

  it('ships real GFD QSM PNGs in 192/256/384/512 and a separate 512 maskable icon', () => {
    const icons = manifestJson().icons as Array<{ src: string; sizes: string; type: string; purpose: string }>;
    expect(Array.isArray(icons)).toBe(true);

    const anywhere = icons.filter((icon) => icon.purpose === 'any');
    expect(anywhere.map((icon) => icon.sizes).sort()).toEqual(['192x192', '256x256', '384x384', '512x512']);

    const maskable = icons.find((icon) => icon.purpose === 'maskable');
    expect(maskable, 'manifest must include a maskable icon for adaptive launchers').toMatchObject({
      sizes: '512x512',
      src: 'brand/gfd/icon-maskable-512.png',
    });
    expect(new Set(icons.map((icon) => icon.src)).size).toBe(icons.length);

    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      expect(icon.src).toMatch(/^brand\/gfd\/icon-(maskable-)?\d+\.png$/);
      expect(new URL(icon.src, 'https://example.test/demo/manifest.webmanifest').pathname).toBe('/demo/' + icon.src);
      // Read the asset sent by the server, not just the source file referenced
      // by the manifest. The PNG IHDR dimensions must match the declaration.
      const png = readFileSync(resolve(DIST, icon.src));
      expect(png.subarray(0, 8).toString('hex'), icon.src).toBe('89504e470d0a1a0a');
      expect(png.toString('ascii', 12, 16), icon.src).toBe('IHDR');
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.src).toBe(icon.sizes);
      const publicAsset = readFileSync(resolve(__dirname, '..', '..', 'public', icon.src));
      expect(png.equals(publicAsset), icon.src).toBe(true);
    }
  });
});

// Always-on assertion: this one reads the source config, so it answers
// before a build too. It is what catches somebody dropping the PWA plugin
// from vite.config.ts, which the build-output half above would report as a
// missing file rather than as a removed plugin.
describe('PWA plugin configuration', () => {
  it('vite.config.ts still wires VitePWA with the GFD QSM manifest', () => {
    const config = readFileSync(resolve(__dirname, '..', '..', 'vite.config.ts'), 'utf-8');
    expect(config).toMatch(/VitePWA\(\{/);
    expect(config).toMatch(/\bname:\s*'GFD QSM'/);
    expect(config).toMatch(/\bshort_name:\s*'GFD QSM'/);
    expect(config).toContain("'#2987F8'");
  });
});
