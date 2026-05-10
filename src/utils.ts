import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const PATH_SEGMENT_RE = /^[A-Za-z0-9._-]+$/u;

export function ensureLogicalPath(input: string): string {
  const trimmed = input.trim().replace(/^\/+/u, '').replace(/\/+$/u, '');
  if (!trimmed) {
    throw new Error('App path is required');
  }

  const segments = trimmed.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || !PATH_SEGMENT_RE.test(segment)) {
      throw new Error(`Invalid app path segment: ${segment || '(empty)'}`);
    }
  }

  return segments.join('/');
}

export function toSafeId(appPath: string): string {
  return ensureLogicalPath(appPath).replaceAll('/', '__');
}

export async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(dirPath: string): Promise<void> {
  await mkdir(dirPath, { recursive: true });
}

export async function writeJson(filePath: string, value: unknown): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  if (!(await exists(filePath))) {
    return fallback;
  }

  const content = await readFile(filePath, 'utf8');
  return JSON.parse(content) as T;
}

export async function removePath(targetPath: string): Promise<void> {
  if (await exists(targetPath)) {
    await rm(targetPath, { recursive: true, force: true });
  }
}

export async function sha256File(filePath: string): Promise<string> {
  const content = await readFile(filePath);
  return createHash('sha256').update(content).digest('hex');
}

export function joinUrlPath(prefix: string, suffix: string): string {
  const normalizedPrefix = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  if (!suffix || suffix === '/') {
    return normalizedPrefix || '/';
  }
  const normalizedSuffix = suffix.startsWith('/') ? suffix : `/${suffix}`;
  return `${normalizedPrefix}${normalizedSuffix}`;
}

export async function requireFile(filePath: string, label: string): Promise<void> {
  if (!(await exists(filePath))) {
    throw new Error(`${label} not found: ${filePath}`);
  }
}

export async function fileSize(filePath: string): Promise<number> {
  const fileStat = await stat(filePath);
  return fileStat.size;
}
