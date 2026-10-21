import { defineConfig, loadEnv } from 'vite';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const base = env.VITE_APP_BASE || '/';
  if (!base.startsWith('/') || !base.endsWith('/')) {
    throw new Error('VITE_APP_BASE must start and end with /, for example / or /centritruck/.');
  }
  const pages = ['', 'admin', 'driver'].flatMap((folder) =>
    readdirSync(resolve(folder || '.'))
      .filter((file) => file.endsWith('.html'))
      .map((file) => resolve(folder, file)),
  );
  return { base, build: { rolldownOptions: { input: pages } }, server: { port: 5173 } };
});
