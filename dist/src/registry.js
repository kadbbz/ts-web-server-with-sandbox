import path from 'node:path';
import { readJson, writeJson } from './utils.js';
export class RegistryStore {
    config;
    filePath;
    constructor(config) {
        this.config = config;
        this.filePath = path.join(this.config.dataDir, 'host', 'registry.json');
    }
    async load() {
        return readJson(this.filePath, { version: 1, apps: [] });
    }
    async save(file) {
        await writeJson(this.filePath, file);
    }
    async list() {
        const file = await this.load();
        return file.apps.sort((a, b) => a.path.localeCompare(b.path));
    }
    async get(appPath) {
        const file = await this.load();
        return file.apps.find((record) => record.path === appPath) ?? null;
    }
    async upsert(record) {
        const file = await this.load();
        const index = file.apps.findIndex((item) => item.path === record.path);
        if (index >= 0) {
            file.apps[index] = record;
        }
        else {
            file.apps.push(record);
        }
        await this.save(file);
    }
    async remove(appPath) {
        const file = await this.load();
        const existing = file.apps.find((record) => record.path === appPath) ?? null;
        if (!existing) {
            return null;
        }
        file.apps = file.apps.filter((record) => record.path !== appPath);
        await this.save(file);
        return existing;
    }
}
