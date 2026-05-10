export interface MinioConfig {
  endpoint: string;
  accessKey: string;
  secretKey: string;
  region?: string;
  forcePathStyle?: boolean;
}

export interface RuntimeConfig {
  appPortStart?: number;
  defaultMemory?: string;
  defaultCpu?: number;
  outboundNetwork?: 'allow' | 'deny';
}

export interface HostConfig {
  host?: string;
  port: number;
  dataDir: string;
  rootDir: string;
  minio: MinioConfig;
  runtime?: RuntimeConfig;
}

export type AppStatus = 'running' | 'failed' | 'stopped';

export interface SandboxMetadata {
  entry: string;
}

export interface RegistryRecord {
  path: string;
  safeId: string;
  bucket: string;
  objectKey: string;
  bundleHash: string;
  installedAt: string;
  updatedAt: string;
  urlPath: string;
  deployDir: string;
  dataDir: string;
  logDir: string;
  status: AppStatus;
  entry: string;
  port: number;
  pid: number | null;
  lastError: string | null;
}

export interface RegistryFile {
  version: 1;
  apps: RegistryRecord[];
}

export interface InstallPayload {
  path: string;
  bucket: string;
  objectKey: string;
}

export interface InstallResult {
  record: RegistryRecord;
  url: string;
}

export interface RemovePayload {
  path: string;
}

export interface StatusPayload {
  path: string;
}
