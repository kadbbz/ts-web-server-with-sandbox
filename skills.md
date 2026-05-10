# Skill: Generate Bundles for Sandstorm Server

Use this guide when generating a Node.js web app bundle for `sandstorm-server`.

## Goal

Produce a `.zip` file that can be installed by IT with:

```bash
sandstorm-server install --path <logical-path> --bucket <bucket> --object-key <object-key>
```

## Hard Requirements

The bundle must satisfy all of the following:

1. The app must be a Node.js web app.
2. The archive format must be `.zip`.
3. The archive must contain exactly one top-level folder.
4. Inside that top-level folder, include:
   - `package.json`
   - the app entry file
   - any runtime assets
5. `package.json` must include:

```json
{
  "name": "example-app",
  "type": "module",
  "sandboxSite": {
    "entry": "server.js"
  }
}
```

6. The app must listen on:
   - `HOST`
   - `PORT`
7. The app must respect:
   - `SITE_BASE_PATH`
   - `SITE_DATA_DIR`

## Routing Rules

The deployed URL is not the domain root. If IT installs with:

```text
--path will/app1
```

the external URL becomes:

```text
/will/app1
```

So the app must:

1. build links under `SITE_BASE_PATH`
2. serve assets under `SITE_BASE_PATH`
3. avoid hardcoded root-relative URLs like `/main.js`
4. avoid redirects to `/`

## Server Pattern

Preferred server shape:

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

## Packaging Rules

Before zipping:

1. include all runtime files
2. do not include secrets
3. do not include `node_modules`
4. do not use absolute paths inside the archive
5. do not include `../` path traversal entries

Required output shape:

```text
my-app.zip
  my-app/
    package.json
    server.js
    public/
```

## Prompting Guidance for OpenClaw or Pi-Mono

When generating the app, instruct the model with constraints like:

```text
Generate a Node.js app for sandstorm-server.
Use ESM.
Set package.json sandboxSite.entry to server.js.
Read HOST, PORT, SITE_BASE_PATH, and SITE_DATA_DIR from env.
Do not hardcode root-relative asset paths.
Output a single-folder zip-ready project.
Do not include node_modules.
```
