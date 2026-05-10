# Skill: Generate Apps for Sandstorm Server

Use this guide when generating a Node.js web app that will run inside `sandstorm-server`.

## Goal

Produce a plain project directory that IT can place under the watched root directory.

Example:

```text
apps/will/app1
```

After the directory appears under the watched root, the server will load it automatically and expose it at:

```text
/will/app1
```

## Hard Requirements

The generated app must satisfy all of the following:

1. The app must be a Node.js web app.
2. The project directory must include `package.json`.
3. `package.json` should include:

```json
{
  "name": "example-app",
  "type": "module",
  "sandboxSite": {
    "entry": "server.js"
  }
}
```

4. The app must listen on:
   - `HOST`
   - `PORT`
5. The app must respect:
   - `SITE_BASE_PATH`
   - `SITE_DATA_DIR`
6. The project must not require `node_modules` to be copied into the watched folder.

## Routing Rules

The app is mounted below a path prefix, not at domain root.

If the folder is:

```text
will/app1
```

the external base path is:

```text
/will/app1
```

So the app must:

1. build links under `SITE_BASE_PATH`
2. serve assets under `SITE_BASE_PATH`
3. avoid hardcoded root-relative URLs like `/main.js`
4. avoid redirects to `/`

## Preferred Server Pattern

```js
import { createServer } from 'node:http';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number.parseInt(process.env.PORT ?? '3000', 10);
const basePath = process.env.SITE_BASE_PATH ?? '';

createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<a href="${basePath}/">Home</a>`);
}).listen(port, host);
```

## Project Rules

The generated directory should:

1. include only runtime source files
2. exclude secrets
3. exclude `node_modules`
4. use a stable entry file such as `server.js`
5. work when copied directly into the watched root tree

## Prompting Guidance for OpenClaw or Pi-Mono

Use constraints like:

```text
Generate a Node.js app for sandstorm-server.
Use ESM.
Set package.json sandboxSite.entry to server.js.
Read HOST, PORT, SITE_BASE_PATH, and SITE_DATA_DIR from env.
Do not hardcode root-relative asset paths.
Output a plain project directory, not a zip file.
Do not include node_modules.
```
