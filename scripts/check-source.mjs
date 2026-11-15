import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const walk = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((item) =>
    item.isDirectory() ? walk(`${folder}/${item.name}`) : [`${folder}/${item.name}`],
  );
const pages = ['', 'admin', 'driver'].flatMap((folder) =>
  readdirSync(folder || '.')
    .filter((n) => n.endsWith('.html'))
    .map((n) => (folder ? `${folder}/${n}` : n)),
);
for (const path of [...pages, ...walk('src')]) {
  assert.doesNotMatch(
    readFileSync(path, 'utf8'),
    /^(?:<<<<<<< .+|=======|>>>>>>> .+)\r?$/m,
    `Unresolved merge conflict in ${path}`,
  );
}
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  assert.match(html, /name="viewport"/);
  assert.match(html, /lang="en"/);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, `Duplicate ID in ${page}`);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const link = match[1];
    if (link.startsWith('#') || link.startsWith('%') || /^(https?:|mailto:|tel:)/.test(link))
      continue;
    const localLink = link.split(/[?#]/)[0];
    const path = localLink.startsWith('/')
      ? resolve(
          localLink.startsWith('/icons/') || localLink.startsWith('/images/') ? 'public' + localLink : '.' + localLink,
        )
      : resolve(dirname(page), localLink);
    assert.ok(existsSync(path), `${page} references missing ${link}`);
  }
}
for (const path of walk('src/js').filter((p) => p.endsWith('.js'))) {
  const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${path}: ${result.stderr}`);
}
assert.ok(
  walk('supabase/migrations').some((p) => p.endsWith('.sql')),
  'Missing migration',
);
const checkBuild = process.argv.includes('--build');
if (checkBuild) {
  assert.ok(existsSync('dist'), 'Missing build output: run npm run build first');
  assert.equal(
    pages.filter((p) => existsSync(`dist/${p}`)).length,
    pages.length,
    'Build omitted HTML pages',
  );
  for (const path of walk('dist'))
    assert.ok(
      !/\.(sql|ts|md|toml)$|\.env|supabase\//.test(path),
      `Unexpected source file published: ${path}`,
    );
}
console.log(
  `PASS ${pages.length} HTML entries: viewport, unique IDs, local links; JavaScript syntax; migration presence${checkBuild ? '; build isolation' : ''}.`,
);
