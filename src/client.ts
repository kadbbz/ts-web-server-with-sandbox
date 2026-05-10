import { request } from 'node:http';
import type { HostConfig, InstallPayload, RemovePayload, StatusPayload } from './types.js';

async function send<T>(config: HostConfig, method: string, route: string, payload?: unknown): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const body = payload ? JSON.stringify(payload) : '';
    const req = request(
      {
        host: config.host ?? '127.0.0.1',
        port: config.port,
        path: route,
        method,
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body)
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode ?? 500) >= 400) {
            reject(new Error(text || `Request failed with status ${res.statusCode}`));
            return;
          }
          resolve((text ? JSON.parse(text) : {}) as T);
        });
      }
    );
    req.on('error', reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

export function installViaHost(config: HostConfig, payload: InstallPayload) {
  return send(config, 'POST', '/_sandbox/install', payload);
}

export function removeViaHost(config: HostConfig, payload: RemovePayload) {
  return send(config, 'POST', '/_sandbox/remove', payload);
}

export function statusViaHost(config: HostConfig, payload: StatusPayload) {
  return send(config, 'POST', '/_sandbox/status', payload);
}

export function listViaHost(config: HostConfig) {
  return send(config, 'GET', '/_sandbox/apps');
}
