import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { request as httpRequest } from 'node:http';
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
async function waitForPort(port, timeoutMs) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
        const ready = await new Promise((resolve) => {
            const req = httpRequest({ host: '127.0.0.1', port, path: '/', method: 'GET', timeout: 1000 }, (res) => {
                res.resume();
                resolve(true);
            });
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
    config;
    processes = new Map();
    constructor(config) {
        this.config = config;
    }
    async start(record) {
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
        }
        catch (error) {
            child.kill('SIGTERM');
            this.processes.delete(record.path);
            throw error;
        }
        return { pid: child.pid ?? 0 };
    }
    async stop(appPath) {
        const child = this.processes.get(appPath);
        if (!child) {
            return;
        }
        await new Promise((resolve) => {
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
    async stopAll() {
        const paths = [...this.processes.keys()];
        for (const appPath of paths) {
            await this.stop(appPath);
        }
    }
}
