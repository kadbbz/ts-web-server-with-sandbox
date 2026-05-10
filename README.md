# Sandstorm Server

## Configuration

The server reads configuration from a YAML file.

Required fields:

- `port`
- `rootDir`

Optional fields:

- `host`
  Default: `127.0.0.1`
- `dataDir`
  Default: `./.sandstorm-data`
- `runtime.appPortStart`
  Default: `4100`
- `runtime.scanDebounceMs`
  Default: `500`

Example `config.yaml`:

```yaml
host: 127.0.0.1
port: 3000
rootDir: ./apps
dataDir: ./.sandstorm-data

runtime:
  appPortStart: 4100
  scanDebounceMs: 500
```

`rootDir` is the directory watched by the server. Each nested folder that contains a `package.json` is treated as one app.

If the directory is:

```text
apps/will/app1
```

the external URL becomes:

```text
http://host:port/will/app1
```

## CLI Usage

Start the host server:

```bash
sandstorm-server --config ./config.yaml start
```

List discovered apps:

```bash
sandstorm-server --config ./config.yaml list
```

Show one app:

```bash
sandstorm-server --config ./config.yaml status --path will/app1
```
