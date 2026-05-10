import * as tar from 'tar';
import { open as openZip } from 'yauzl';
import { fileSize } from './utils.js';
const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
export function ensureSupportedArchive(objectKey) {
    if (!objectKey.endsWith('.tgz') &&
        !objectKey.endsWith('.tar.gz') &&
        !objectKey.endsWith('.zip')) {
        throw new Error('Only .tgz, .tar.gz, or .zip archives are supported');
    }
}
function isZip(filePath) {
    return filePath.endsWith('.zip');
}
function validateArchiveEntryPath(entryPath) {
    const normalized = entryPath.replaceAll('\\', '/');
    if (normalized.startsWith('/') || normalized.includes('../')) {
        throw new Error(`Archive contains unsafe path: ${entryPath}`);
    }
}
function ensureSingleTopLevel(partsSet) {
    if (partsSet.size !== 1) {
        throw new Error('Archive must contain exactly one top-level folder');
    }
}
function getTopLevelDirectory(entryPath) {
    const normalized = entryPath.replaceAll('\\', '/');
    const parts = normalized.split('/').filter(Boolean);
    if (parts.length === 1 && normalized.endsWith('/')) {
        return parts[0] ?? null;
    }
    if (parts.length < 2) {
        return null;
    }
    return parts[0] ?? null;
}
export async function validateArchive(filePath) {
    const size = await fileSize(filePath);
    if (size <= 0) {
        throw new Error('Archive file is empty');
    }
    if (size > MAX_ARCHIVE_BYTES) {
        throw new Error(`Archive exceeds size limit of ${MAX_ARCHIVE_BYTES} bytes`);
    }
    if (isZip(filePath)) {
        await validateZip(filePath);
        return;
    }
    const topLevels = new Set();
    await tar.t({
        file: filePath,
        onentry: (entry) => {
            validateArchiveEntryPath(entry.path);
            const first = getTopLevelDirectory(entry.path);
            if (first) {
                topLevels.add(first);
            }
        }
    });
    ensureSingleTopLevel(topLevels);
}
export async function extractArchive(filePath, destinationDir) {
    if (isZip(filePath)) {
        await extractZip(filePath, destinationDir);
        return;
    }
    await tar.x({
        file: filePath,
        cwd: destinationDir,
        strip: 1
    });
}
async function validateZip(filePath) {
    const topLevels = new Set();
    const zipFile = await new Promise((resolve, reject) => {
        openZip(filePath, { lazyEntries: true }, (error, zip) => {
            if (error || !zip) {
                reject(error ?? new Error('Failed to open zip archive'));
                return;
            }
            resolve(zip);
        });
    });
    await new Promise((resolve, reject) => {
        zipFile.readEntry();
        zipFile.on('entry', (entry) => {
            try {
                validateArchiveEntryPath(entry.fileName);
                const first = getTopLevelDirectory(entry.fileName);
                if (first) {
                    topLevels.add(first);
                }
                zipFile.readEntry();
            }
            catch (error) {
                zipFile.close();
                reject(error);
            }
        });
        zipFile.on('end', () => {
            try {
                ensureSingleTopLevel(topLevels);
                resolve();
            }
            catch (error) {
                reject(error);
            }
        });
        zipFile.on('error', reject);
    });
}
async function extractZip(filePath, destinationDir) {
    const { mkdir, writeFile } = await import('node:fs/promises');
    const { dirname, join } = await import('node:path');
    const zipFile = await new Promise((resolve, reject) => {
        openZip(filePath, { lazyEntries: true }, (error, zip) => {
            if (error || !zip) {
                reject(error ?? new Error('Failed to open zip archive'));
                return;
            }
            resolve(zip);
        });
    });
    let prefix = null;
    await new Promise((resolve, reject) => {
        zipFile.readEntry();
        zipFile.on('entry', (entry) => {
            try {
                validateArchiveEntryPath(entry.fileName);
            }
            catch (error) {
                zipFile.close();
                reject(error);
                return;
            }
            const normalized = entry.fileName.replaceAll('\\', '/');
            const parts = normalized.split('/').filter(Boolean);
            if (parts.length === 0) {
                zipFile.readEntry();
                return;
            }
            if (!prefix) {
                prefix = parts[0];
            }
            const relativeParts = parts[0] === prefix ? parts.slice(1) : parts;
            if (relativeParts.length === 0) {
                zipFile.readEntry();
                return;
            }
            const targetPath = join(destinationDir, ...relativeParts);
            if (normalized.endsWith('/')) {
                mkdir(targetPath, { recursive: true })
                    .then(() => zipFile.readEntry())
                    .catch(reject);
                return;
            }
            zipFile.openReadStream(entry, (error, stream) => {
                if (error || !stream) {
                    reject(error ?? new Error('Failed to read zip entry'));
                    return;
                }
                const chunks = [];
                stream.on('data', (chunk) => {
                    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                });
                stream.on('error', reject);
                stream.on('end', async () => {
                    try {
                        await mkdir(dirname(targetPath), { recursive: true });
                        await writeFile(targetPath, Buffer.concat(chunks));
                        zipFile.readEntry();
                    }
                    catch (writeError) {
                        reject(writeError);
                    }
                });
            });
        });
        zipFile.on('end', () => resolve());
        zipFile.on('error', reject);
    });
}
