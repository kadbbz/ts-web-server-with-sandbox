import path from 'node:path';
import process from 'node:process';
import type { HostConfig } from './types.js';
import { ensureDir } from './utils.js';

function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getOptionalEnv(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

function getOptionalNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid integer environment variable: ${name}`);
  }
  return parsed;
}

function getOptionalBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) {
    return fallback;
  }
  if (raw === 'true' || raw === '1' || raw === 'yes') {
    return true;
  }
  if (raw === 'false' || raw === '0' || raw === 'no') {
    return false;
  }
  throw new Error(`Invalid boolean environment variable: ${name}`);
}

function getOptionalOutboundMode(name: string, fallback: 'allow' | 'deny'): 'allow' | 'deny' {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) {
    return fallback;
  }
  if (raw === 'allow' || raw === 'deny') {
    return raw;
  }
  throw new Error(`Invalid outbound network mode for ${name}`);
}

export async function loadConfig(): Promise<HostConfig> {
  const config: HostConfig = {
    host: getOptionalEnv('SS_HOST', '127.0.0.1'),
    port: getOptionalNumber('SS_PORT', 3000),
    dataDir: path.resolve(getOptionalEnv('SS_DATA_DIR', './.ss-data')),
    rootDir: path.resolve(getOptionalEnv('SS_ROOT_DIR', './.ss-apps')),
    minio: {
      endpoint: getRequiredEnv('SS_S3_ENDPOINT'),
      accessKey: getRequiredEnv('SS_S3_ACCESS_KEY'),
      secretKey: getRequiredEnv('SS_S3_SECRET_KEY'),
      region: getOptionalEnv('SS_S3_REGION', 'us-east-1'),
      forcePathStyle: getOptionalBoolean('SS_S3_FORCE_PATH_STYLE', true)
    },
    runtime: {
      appPortStart: getOptionalNumber('SS_APP_PORT_START', 4100),
      defaultMemory: getOptionalEnv('SS_DEFAULT_MEMORY', '512m'),
      defaultCpu: getOptionalNumber('SS_DEFAULT_CPU', 1),
      outboundNetwork: getOptionalOutboundMode('SS_OUTBOUND_NETWORK', 'deny')
    }
  };

  await ensureDir(config.dataDir);
  await ensureDir(config.rootDir);
  await ensureDir(path.join(config.dataDir, 'host'));
  await ensureDir(path.join(config.dataDir, 'apps'));

  return config;
}
