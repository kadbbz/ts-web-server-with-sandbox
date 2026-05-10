import path from 'node:path';
import { readFile } from 'node:fs/promises';
import YAML from 'yaml';
import type { HostConfig } from './types.js';
import { ensureDir } from './utils.js';

export async function loadConfig(configPath: string): Promise<HostConfig> {
  const resolvedPath = path.resolve(configPath);
  const raw = await readFile(resolvedPath, 'utf8');
  const parsed = YAML.parse(raw) as Partial<HostConfig> | null;

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Invalid YAML config: ${resolvedPath}`);
  }

  if (!parsed.port || !parsed.rootDir) {
    throw new Error('Config must include port and rootDir');
  }

  const config: HostConfig = {
    host: parsed.host ?? '127.0.0.1',
    port: parsed.port,
    rootDir: path.resolve(parsed.rootDir),
    dataDir: path.resolve(parsed.dataDir ?? './.sandstorm-data'),
    runtime: {
      appPortStart: parsed.runtime?.appPortStart ?? 4100,
      scanDebounceMs: parsed.runtime?.scanDebounceMs ?? 500
    }
  };

  await ensureDir(config.rootDir);
  await ensureDir(config.dataDir);
  await ensureDir(path.join(config.dataDir, 'apps'));

  return config;
}
