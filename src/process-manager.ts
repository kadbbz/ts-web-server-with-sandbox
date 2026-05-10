import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { request as httpRequest } from 'node:http';
import type { HostConfig, RegistryRecord } from './types.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPort(port: number, timeoutMs: number): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const ready = await new Promise<boolean>((resolve) => {
      const req = httpRequest(
        { host: '127.0.0.1', port, path: '/', method: 'GET', timeout: 1000 },
        (res) => {
          res.resume();
          resolve(true);
        }
      );
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.on('error', () => resolve(false));
      req.end();
    });

    if (ready) {
      return;
    }

    await sleep(250);
  }

  throw new Error(`Timed out waiting for app port ${port}`);
}

export class ProcessManager {
  private readonly processes = new Map<string, ChildProcess>();

  constructor(private readonly config: HostConfig) {}

  async start(record: RegistryRecord): Promise<{ pid: number }> {
    await mkdir(record.logDir, { recursive: true });

    const stdoutFile = createWriteStream(path.join(record.logDir, 'stdout.log'), { flags: 'a' });
    const stderrFile = createWriteStream(path.join(record.logDir, 'stderr.log'), { flags: 'a' });
    const entryPath = path.join(record.deployDir, record.entry);
    const child = spawn(process.execPath, [entryPath], {
      cwd: record.deployDir,
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(record.port),
        SITE_BASE_PATH: record.urlPath,
        SITE_DATA_DIR: record.dataDir
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    child.stdout?.pipe(stdoutFile);
    child.stderr?.pipe(stderrFile);
    this.processes.set(record.path, child);

    try {
      await waitForPort(record.port, 15000);
    } catch (error) {
      child.kill('SIGTERM');
      this.processes.delete(record.path);
      throw error;
    }

    return { pid: child.pid ?? 0 };
  }

  async stop(appPath: string): Promise<void> {
    const child = this.processes.get(appPath);
    if (!child) {
      return;
    }

    await new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(() => {
        if (child.exitCode === null) {
          child.kill('SIGKILL');
        }
      }, 4000);
    });

    this.processes.delete(appPath);
  }

  async stopAll(): Promise<void> {
    const paths = [...this.processes.keys()];
    for (const appPath of paths) {
      await this.stop(appPath);
    }
  }
}
