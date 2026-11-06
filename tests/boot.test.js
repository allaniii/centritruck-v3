import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import { build } from 'vite';

const entries = ['admin', 'driver'].flatMap(role =>
  readdirSync(`src/js/pages/${role}`).map(file => `./pages/${role}/${file}`),
);
let sequence = 0;

async function boot(html, pages) {
  const { document, window } = parseHTML(html);
  Object.assign(globalThis, { document, window, Node: window.Node });
  window.matchMedia = () => ({ matches: true });
  globalThis.__bootTestPages = pages;
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      if (!url.includes('/src/js/boot.js?')) return result;
      return {
        ...result,
        source: result.source.toString().replace(
          "import.meta.glob('./pages/**/*.js')",
          'globalThis.__bootTestPages',
        ),
      };
    },
  });
  try {
    await import(`../src/js/boot.js?boot-test=${sequence++}`);
    return document;
  } finally {
    hooks.deregister();
    delete globalThis.__bootTestPages;
  }
}

test('Production HTML starts the correct portal module and clears the loading screen', async () => {
  // Use Vite's actual HTML output: it replaces module scripts and drops their data attributes.
  const result = await build({ logLevel: 'silent', build: { write: false } });
  const pages = result.output.filter(file => /^(admin|driver)\/.*\.html$/.test(file.fileName));
  assert.equal(pages.length, 13);
  for (const page of pages) {
    const expected = `./pages/${page.fileName.replace(/\.html$/, '.js')}`
      .replace('/admin/drivers.js', '/admin/driver-directory.js');
    const calls = [];
    const loaders = Object.fromEntries(entries.map(entry => [entry, async () => calls.push(entry)]));
    const document = await boot(String(page.source), loaders);
    assert.deepEqual(calls, [expected], page.fileName);
    assert.equal(document.body.hasAttribute('data-loading'), false, page.fileName);
    assert.equal(Boolean(document.querySelector('#page-loading')), false, page.fileName);
    assert.equal(document.querySelector('#main > [role="alert"]')?.textContent, undefined, page.fileName);
  }
});

test('Missing page metadata displays an error and clears the loading screen', async () => {
  const document = await boot(
    '<html><body data-loading><main id="main"></main><div id="page-loading">Loading</div></body></html>',
    {},
  );
  assert.match(document.querySelector('[role="alert"]').textContent, /Page could not be loaded/);
  assert.equal(document.body.hasAttribute('data-loading'), false);
  assert.equal(document.querySelector('#page-loading'), null);
});

test('Page import failures display an error and clear the loading screen', async () => {
  const document = await boot(readFileSync('admin/dashboard.html', 'utf8'), {
    './pages/admin/dashboard.js': async () => { throw new Error('Unable to load the dashboard.'); },
  });
  assert.match(document.querySelector('[role="alert"]').textContent, /Unable to load the dashboard/);
  assert.equal(document.body.hasAttribute('data-loading'), false);
  assert.equal(document.querySelector('#page-loading'), null);
});
