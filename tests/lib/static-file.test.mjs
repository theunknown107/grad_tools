import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { staticFile } from './static-file.mjs';

// A served directory beside a file that must never be reachable from it.
const sandbox = mkdtempSync(join(tmpdir(), 'qa-static-'));
const dist = join(sandbox, 'dist');
mkdirSync(join(dist, 'assets'), { recursive: true });
writeFileSync(join(dist, 'index.html'), '<!doctype html>');
writeFileSync(join(dist, 'assets', 'app.js'), '');
writeFileSync(join(sandbox, 'secret.txt'), 'outside');
mkdirSync(join(sandbox, 'outside-dir'));
writeFileSync(join(sandbox, 'outside-dir', 'secret.txt'), 'outside');
// A junction needs no privilege on Windows and is a plain dir symlink elsewhere.
symlinkSync(join(sandbox, 'outside-dir'), join(dist, 'escape'), 'junction');

afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

const index = staticFile(dist, '/');

describe('staticFile', () => {
  it('serves files inside the root, ignoring the query string', () => {
    expect(staticFile(dist, '/assets/app.js')).toBe(resolve(index, '..', 'assets', 'app.js'));
    expect(staticFile(dist, '/assets/app.js?v=1')).toBe(resolve(index, '..', 'assets', 'app.js'));
  });

  it('falls back to index.html for routes and missing files', () => {
    expect(index.endsWith('index.html')).toBe(true);
    for (const path of ['/timetable', '/results/sem-3', '/missing.js', '', undefined]) {
      expect(staticFile(dist, path)).toBe(index);
    }
  });

  it.each([
    '/../secret.txt',
    '/../../secret.txt',
    '/assets/../../secret.txt',
    '/..%2fsecret.txt',
    '/%2e%2e/secret.txt',
    '/%2e%2e%5csecret.txt',
    '\\..\\secret.txt',
    '//../secret.txt',
    `/${sandbox}/secret.txt`,
    '/C:/Windows/win.ini',
    '/c:%5cWindows%5cwin.ini',
    '/index.html%00.js',
    '/%E0%A4%A',
    '/escape/secret.txt',
  ])('never leaves the root for %s', (path) => {
    expect(staticFile(dist, path)).toBe(index);
  });
});
