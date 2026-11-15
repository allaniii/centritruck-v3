import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script = fileURLToPath(new URL('../scripts/check-source.mjs', import.meta.url));
const html = '<html lang="en"><meta name="viewport" content="width=device-width"></html>';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'centritruck-source-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ['admin', 'driver', 'src/js', 'supabase/migrations'])
    mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, 'index.html'), html);
  writeFileSync(join(root, 'supabase/migrations/001.sql'), '-- fixture');
  return root;
}

function check(root, ...args) {
  return spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
}

test('Source checks ignore stale output; build checks still reject published configuration', t => {
  const root = fixture(t);
  mkdirSync(join(root, 'dist'));
  writeFileSync(join(root, 'dist/index.html'), html);
  writeFileSync(join(root, 'dist/netlify.toml'), '[build]');
  const source = check(root);
  assert.equal(source.status, 0, source.stderr);
  assert.doesNotMatch(source.stdout, /build isolation/);
  const build = check(root, '--build');
  assert.notEqual(build.status, 0);
  assert.match(build.stderr, /Unexpected source file published: dist\/netlify.toml/);
});

test('Build checks require output and all HTML entries', t => {
  const root = fixture(t);
  assert.match(check(root, '--build').stderr, /Missing build output/);
  mkdirSync(join(root, 'dist'));
  const incomplete = check(root, '--build');
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr, /Build omitted HTML pages/);
  writeFileSync(join(root, 'dist/index.html'), html);
  const complete = check(root, '--build');
  assert.equal(complete.status, 0, complete.stderr);
  assert.match(complete.stdout, /build isolation/);
});
