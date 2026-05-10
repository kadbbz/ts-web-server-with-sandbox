# Sandstorm Server

## Configuration

The server reads configuration from environment variables only. Every variable must use the `SS_` prefix.

Required S3-compatible variables:

- `SS_S3_ENDPOINT`
- `SS_S3_ACCESS_KEY`
- `SS_S3_SECRET_KEY`

Optional variables:

- `SS_HOST`
  Default: `127.0.0.1`
- `SS_PORT`
  Default: `3000`
- `SS_DATA_DIR`
  Default: `./.ss-data`
- `SS_ROOT_DIR`
  Default: `./.ss-apps`
- `SS_S3_REGION`
  Default: `us-east-1`
- `SS_S3_FORCE_PATH_STYLE`
  Default: `true`
- `SS_APP_PORT_START`
  Default: `4100`
- `SS_DEFAULT_MEMORY`
  Default: `512m`
- `SS_DEFAULT_CPU`
  Default: `1`
- `SS_OUTBOUND_NETWORK`
  Default: `deny`

Example:

```bash
export SS_HOST=127.0.0.1
export SS_PORT=3000
export SS_DATA_DIR=/srv/sandstorm/data
export SS_ROOT_DIR=/srv/sandstorm/apps
export SS_S3_ENDPOINT=http://127.0.0.1:9000
export SS_S3_ACCESS_KEY=minioadmin
export SS_S3_SECRET_KEY=minioadmin
export SS_S3_REGION=us-east-1
export SS_S3_FORCE_PATH_STYLE=true
export SS_APP_PORT_START=4100
```

## CLI Usage

Start the host server:

```bash
sandstorm-server start
```

Install or replace an app:

```bash
sandstorm-server install \
  --path will/app1 \
  --bucket reviewed-apps \
  --object-key submissions/will-app1.zip
```

Remove an app:

```bash
sandstorm-server remove --path will/app1
```

List installed apps:

```bash
sandstorm-server list
```

Show one app:

```bash
sandstorm-server status --path will/app1
```
