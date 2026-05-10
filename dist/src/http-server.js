import { createServer } from 'node:http';
async function readJsonBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const body = Buffer.concat(chunks).toString('utf8');
    return JSON.parse(body || '{}');
}
function sendJson(res, statusCode, payload) {
    const body = `${JSON.stringify(payload, null, 2)}\n`;
    res.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(body)
    });
    res.end(body);
}
function sendText(res, statusCode, payload) {
    res.writeHead(statusCode, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(payload);
}
export function createHostServer(service) {
    return createServer(async (req, res) => {
        try {
            const requestUrl = new URL(req.url ?? '/', `http://${service.config.host}:${service.config.port}`);
            if (requestUrl.pathname === '/_sandbox/health') {
                sendJson(res, 200, { ok: true });
                return;
            }
            if (requestUrl.pathname === '/_sandbox/apps' && req.method === 'GET') {
                sendJson(res, 200, await service.list());
                return;
            }
            if (requestUrl.pathname === '/_sandbox/install' && req.method === 'POST') {
                sendJson(res, 200, await service.install(await readJsonBody(req)));
                return;
            }
            if (requestUrl.pathname === '/_sandbox/remove' && req.method === 'POST') {
                sendJson(res, 200, await service.remove(await readJsonBody(req)));
                return;
            }
            if (requestUrl.pathname === '/_sandbox/status' && req.method === 'POST') {
                const status = await service.status(await readJsonBody(req));
                if (!status) {
                    sendText(res, 404, 'Not found');
                    return;
                }
                sendJson(res, 200, status);
                return;
            }
            await service.handleProxy(req, res);
        }
        catch (error) {
            sendText(res, 500, error instanceof Error ? error.message : String(error));
        }
    });
}
