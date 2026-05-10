import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import type { HostConfig } from './types.js';

export async function downloadObject(
  config: HostConfig,
  bucket: string,
  objectKey: string,
  destinationFile: string
): Promise<void> {
  const endpoint = new URL(config.minio.endpoint);
  const objectPath = objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/u, '')}/${encodeURIComponent(bucket)}/${objectPath}`;

  let response: Response;
  try {
    response = await fetch(endpoint);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to download s3://${bucket}/${objectKey}: ${message}`);
  }

  if (!response.ok || !response.body) {
    throw new Error(`Failed to download s3://${bucket}/${objectKey}: HTTP ${response.status}`);
  }

  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(destinationFile);
    const body = Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream);
    body.on('error', reject);
    output.on('error', reject);
    output.on('finish', resolve);
    body.pipe(output);
  });
}
