import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
export async function downloadObject(config, bucket, objectKey, destinationFile) {
    const endpoint = new URL(config.minio.endpoint);
    const objectPath = objectKey
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
    endpoint.pathname = `${endpoint.pathname.replace(/\/$/u, '')}/${encodeURIComponent(bucket)}/${objectPath}`;
    let response;
    try {
        response = await fetch(endpoint);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Failed to download s3://${bucket}/${objectKey}: ${message}`);
    }
    if (!response.ok || !response.body) {
        throw new Error(`Failed to download s3://${bucket}/${objectKey}: HTTP ${response.status}`);
    }
    await new Promise((resolve, reject) => {
        const output = createWriteStream(destinationFile);
        const body = Readable.fromWeb(response.body);
        body.on('error', reject);
        output.on('error', reject);
        output.on('finish', resolve);
        body.pipe(output);
    });
}
