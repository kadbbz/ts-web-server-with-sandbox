export interface RuntimeConfig {
  appPortStart?: number;
  scanDebounceMs?: number;
}

export interface HostConfig {
  host?: string;
  port: number;
  rootDir: string;
  dataDir: string;
  runtime?: RuntimeConfig;
}

export type AppStatus = 'running' | 'failed' | 'stopped';

export interface AppRecord {
  path: string;
  safeId: string;
  urlPath: string;
  sourceDir: string;
  dataDir: string;
  logDir: string;
  entry: string;
  port: number;
  pid: number | null;
  status: AppStatus;
  updatedAt: string;
  lastError: string | null;
}

export interface StatusPayload {
  path: string;
}
