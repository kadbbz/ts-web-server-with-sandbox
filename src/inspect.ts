import path from 'node:path';
import { readFile } from 'node:fs/promises';
import type { SandboxMetadata } from './types.js';
import { exists } from './utils.js';

const ENTRY_CANDIDATES = [
  'server.js',
  'app.js',
  'index.js',
  'server.mjs',
  'app.mjs',
  'index.mjs',
  'server.cjs',
  'app.cjs',
  'index.cjs',
  path.join('src', 'server.js'),
  path.join('src', 'app.js'),
  path.join('src', 'index.js')
];

export async function inspectBundle(bundleDir: string): Promise<SandboxMetadata> {
  const packageJsonPath = path.join(bundleDir, 'package.json');
  if (!(await exists(packageJsonPath))) {
    throw new Error('package.json is required in the bundle');
  }

  const packageJson = JSON.parse(await readFile(packageJsonPath, 'utf8')) as {
    main?: string;
    sandboxSite?: { entry?: string };
  };

  const candidates = [packageJson.sandboxSite?.entry, packageJson.main, ...ENTRY_CANDIDATES].filter(
    (value): value is string => Boolean(value)
  );

  for (const candidate of candidates) {
    const fullPath = path.resolve(bundleDir, candidate);
    if (fullPath.startsWith(bundleDir) && (await exists(fullPath))) {
      return {
        entry: path.relative(bundleDir, fullPath)
      };
    }
  }

  throw new Error('Bundle does not contain a valid entry file');
}
