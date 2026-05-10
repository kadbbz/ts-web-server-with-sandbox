import path from 'node:path';
import { readdir, stat, watch } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { ProcessManager } from './process-manager.js';
import { inspectAppSource } from './inspect.js';
import { ensureDir, ensureLogicalPath, exists, removePath, toSafeId } from './utils.js';
async function walkAppDirs(rootDir, prefix = '') {
    const entries = await readdir(path.join(rootDir, prefix), { withFileTypes: true });
    const found = [];
    for (const entry of entries) {
        if (!entry.isDirectory()) {
            continue;
        }
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
        const fullPath = path.join(rootDir, relativePath);
        const packageJsonPath = path.join(fullPath, 'package.json');
        if (await exists(packageJsonPath)) {
            found.push(relativePath);
            continue;
        }
        const nested = await walkAppDirs(rootDir, relativePath);
        found.push(...nested);
    }
    return found;
}
export class AppService {
    processManager = new ProcessManager();
    config;
    records = new Map();
    nextPort;
    watcherAbort = null;
    syncTimer = null;
    syncInFlight = null;
    constructor(config) {
        this.config = config;
        this.nextPort = this.config.runtime?.appPortStart ?? 4100;
    }
    async bootstrap() {
        await this.sync();
        await this.startWatcher();
    }
    async shutdown() {
        if (this.watcherAbort) {
            this.watcherAbort.abort();
            this.watcherAbort = null;
        }
        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
            this.syncTimer = null;
        }
        await this.processManager.stopAll();
    }
    async list() {
        return [...this.records.values()].sort((a, b) => a.path.localeCompare(b.path));
    }
    async status(payload) {
        return this.records.get(ensureLogicalPath(payload.path)) ?? null;
    }
    async handleProxy(req, res) {
        const requestUrl = new URL(req.url ?? '/', `http://${this.config.host}:${this.config.port}`);
        const matched = [...this.records.values()]
            .filter((app) => requestUrl.pathname === app.urlPath || requestUrl.pathname.startsWith(`${app.urlPath}/`))
            .sort((a, b) => b.urlPath.length - a.urlPath.length)[0];
        if (!matched) {
            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('Unknown app path');
            return;
        }
        if (matched.status !== 'running') {
            res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
            res.end(`App is not running: ${matched.status}`);
            return;
        }
        const targetPath = requestUrl.pathname.slice(matched.urlPath.length) || '/';
        const upstream = httpRequest({
            host: '127.0.0.1',
            port: matched.port,
            method: req.method,
            path: `${targetPath}${requestUrl.search}`,
            headers: {
                ...req.headers,
                host: `127.0.0.1:${matched.port}`,
                'x-forwarded-prefix': matched.urlPath
            }
        }, (upstreamRes) => {
            res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
            upstreamRes.pipe(res);
        });
        upstream.on('error', (error) => {
            res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
            res.end(`Proxy error: ${error.message}`);
        });
        req.pipe(upstream);
    }
    async sync() {
        if (this.syncInFlight) {
            return this.syncInFlight;
        }
        this.syncInFlight = this.performSync().finally(() => {
            this.syncInFlight = null;
        });
        return this.syncInFlight;
    }
    async performSync() {
        await ensureDir(this.config.rootDir);
        const discovered = await walkAppDirs(this.config.rootDir);
        const seen = new Set(discovered.map((value) => ensureLogicalPath(value)));
        for (const appPath of discovered) {
            await this.reconcileApp(ensureLogicalPath(appPath));
        }
        for (const existing of [...this.records.keys()]) {
            if (!seen.has(existing)) {
                await this.removeApp(existing);
            }
        }
    }
    async reconcileApp(appPath) {
        const sourceDir = path.join(this.config.rootDir, appPath);
        const metadata = await inspectAppSource(sourceDir);
        const sourceStat = await stat(path.join(sourceDir, metadata.entry));
        const updatedAt = sourceStat.mtime.toISOString();
        const safeId = toSafeId(appPath);
        const existing = this.records.get(appPath);
        if (existing && existing.entry === metadata.entry && existing.updatedAt === updatedAt) {
            return;
        }
        const record = {
            path: appPath,
            safeId,
            urlPath: `/${appPath}`,
            sourceDir,
            dataDir: path.join(this.config.dataDir, 'apps', safeId, 'data'),
            logDir: path.join(this.config.dataDir, 'apps', safeId, 'logs'),
            entry: metadata.entry,
            port: existing?.port ?? this.nextPort++,
            pid: null,
            status: 'stopped',
            updatedAt,
            lastError: null
        };
        await ensureDir(record.dataDir);
        await ensureDir(record.logDir);
        if (existing) {
            await this.processManager.stop(appPath);
        }
        try {
            const result = await this.processManager.start(record);
            record.pid = result.pid;
            record.status = 'running';
            this.records.set(appPath, record);
        }
        catch (error) {
            record.status = 'failed';
            record.lastError = error instanceof Error ? error.message : String(error);
            this.records.set(appPath, record);
        }
    }
    async removeApp(appPath) {
        const existing = this.records.get(appPath);
        if (!existing) {
            return;
        }
        await this.processManager.stop(appPath);
        this.records.delete(appPath);
        await removePath(path.join(this.config.dataDir, 'apps', existing.safeId));
    }
    scheduleSync() {
        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
        }
        this.syncTimer = setTimeout(() => {
            this.sync().catch(() => {
                // Keep watcher alive.
            });
        }, this.config.runtime?.scanDebounceMs ?? 500);
    }
    async startWatcher() {
        this.watcherAbort = new AbortController();
        const loop = async () => {
            try {
                const watcher = watch(this.config.rootDir, {
                    recursive: true,
                    signal: this.watcherAbort?.signal
                });
                for await (const _event of watcher) {
                    this.scheduleSync();
                }
            }
            catch {
                if (!this.watcherAbort?.signal.aborted) {
                    setTimeout(() => {
                        loop().catch(() => {
                            // Ignore restart errors.
                        });
                    }, 1000);
                }
            }
        };
        loop().catch(() => {
            // Ignore initial watch errors.
        });
    }
}
