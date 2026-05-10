import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { request as httpRequest } from 'node:http';
import { URL } from 'node:url';
import { ensureSupportedArchive, extractArchive, validateArchive } from './archive.js';
import { loadConfig } from './config.js';
import { inspectBundle } from './inspect.js';
import { downloadObject } from './minio.js';
import { ProcessManager } from './process-manager.js';
import { RegistryStore } from './registry.js';
import { ensureDir, ensureLogicalPath, removePath, sha256File, toSafeId, writeJson } from './utils.js';
export class AppService {
    registry;
    processManager;
    config;
    nextPort;
    constructor(config) {
        this.config = config;
        this.registry = new RegistryStore(config);
        this.processManager = new ProcessManager(config);
        this.nextPort = this.config.runtime?.appPortStart ?? 4100;
    }
    async bootstrap() {
        const apps = await this.registry.list();
        for (const app of apps) {
            try {
                const result = await this.processManager.start(app);
                app.pid = result.pid;
                app.status = 'running';
                app.lastError = null;
                await this.registry.upsert(app);
                this.nextPort = Math.max(this.nextPort, app.port + 1);
            }
            catch (error) {
                app.pid = null;
                app.status = 'failed';
                app.lastError = error instanceof Error ? error.message : String(error);
                await this.registry.upsert(app);
            }
        }
    }
    async shutdown() {
        await this.processManager.stopAll();
    }
    async install(payload) {
        const appPath = ensureLogicalPath(payload.path);
        ensureSupportedArchive(payload.objectKey);
        const safeId = toSafeId(appPath);
        const bundleDir = path.join(this.config.rootDir, safeId);
        const appDataRoot = path.join(this.config.dataDir, 'apps', safeId);
        const dataDir = path.join(appDataRoot, 'data');
        const logDir = path.join(appDataRoot, 'logs');
        const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sandbox-webserver-'));
        const archivePath = path.join(tmpDir, 'bundle.tgz');
        await ensureDir(appDataRoot);
        await ensureDir(dataDir);
        await ensureDir(logDir);
        try {
            await downloadObject(this.config, payload.bucket, payload.objectKey, archivePath);
            await validateArchive(archivePath);
            const bundleHash = await sha256File(archivePath);
            await removePath(bundleDir);
            await ensureDir(bundleDir);
            await extractArchive(archivePath, bundleDir);
            const metadata = await inspectBundle(bundleDir);
            const existing = await this.registry.get(appPath);
            if (existing) {
                await this.processManager.stop(appPath);
            }
            const port = existing?.port ?? this.nextPort++;
            const now = new Date().toISOString();
            const record = {
                path: appPath,
                safeId,
                bucket: payload.bucket,
                objectKey: payload.objectKey,
                bundleHash,
                installedAt: existing?.installedAt ?? now,
                updatedAt: now,
                urlPath: `/${appPath}`,
                deployDir: bundleDir,
                dataDir,
                logDir,
                status: 'stopped',
                entry: metadata.entry,
                port,
                pid: null,
                lastError: null
            };
            try {
                const result = await this.processManager.start(record);
                record.status = 'running';
                record.pid = result.pid;
                await this.registry.upsert(record);
            }
            catch (error) {
                record.status = 'failed';
                record.lastError = error instanceof Error ? error.message : String(error);
                record.pid = null;
                await this.registry.upsert(record);
                throw error;
            }
            await writeJson(path.join(appDataRoot, 'install.json'), record);
            return {
                record,
                url: this.resolveUrl(record.urlPath)
            };
        }
        finally {
            await rm(tmpDir, { recursive: true, force: true });
        }
    }
    async remove(payload) {
        const appPath = ensureLogicalPath(payload.path);
        const existing = await this.registry.get(appPath);
        if (!existing) {
            return { removed: false };
        }
        await this.processManager.stop(appPath);
        await this.registry.remove(appPath);
        await removePath(path.join(this.config.rootDir, existing.safeId));
        await removePath(path.join(this.config.dataDir, 'apps', existing.safeId));
        return { removed: true };
    }
    async list() {
        return this.registry.list();
    }
    async status(payload) {
        return this.registry.get(ensureLogicalPath(payload.path));
    }
    resolveUrl(urlPath) {
        return `http://${this.config.host ?? '127.0.0.1'}:${this.config.port}${urlPath}`;
    }
    async handleProxy(req, res) {
        const apps = await this.registry.list();
        const requestUrl = new URL(req.url ?? '/', `http://${this.config.host}:${this.config.port}`);
        const matched = apps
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
}
export async function buildService() {
    const config = await loadConfig();
    return new AppService(config);
}
