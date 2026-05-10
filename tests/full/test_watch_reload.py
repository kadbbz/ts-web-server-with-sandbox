import json
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[2]
CLI = ["npx", "tsx", "src/cli.ts"]


def wait_json(url, timeout=20):
    started = time.time()
    last_error = None
    while time.time() - started < timeout:
        try:
            with urlopen(url) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            last_error = exc
            time.sleep(0.2)
    raise TimeoutError(f"{url} last_error={last_error}")


def wait_status(url, expected_status, timeout=10):
    started = time.time()
    while time.time() - started < timeout:
        try:
            with urlopen(url) as response:
                if response.status == expected_status:
                    return
        except Exception:
            pass
        time.sleep(0.2)
    raise TimeoutError(url)


class WatchReloadTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = Path(tempfile.mkdtemp(prefix="sandstorm-full-"))
        self.root_dir = self.tmpdir / "apps"
        self.root_dir.mkdir(parents=True, exist_ok=True)
        self.data_dir = self.tmpdir / "data"
        self.host_port = self._free_port()
        self.app_port_start = self._free_port()
        self.config_path = self.tmpdir / "config.yaml"
        self.config_path.write_text(
            "\n".join(
                [
                    "host: 127.0.0.1",
                    f"port: {self.host_port}",
                    f"rootDir: {self.root_dir}",
                    f"dataDir: {self.data_dir}",
                    "runtime:",
                    f"  appPortStart: {self.app_port_start}",
                    "  scanDebounceMs: 200",
                ]
            ),
            encoding="utf-8",
        )
        self.host_process = None

    def tearDown(self):
        if self.host_process is not None:
            self.host_process.terminate()
            try:
                self.host_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.host_process.kill()
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _free_port(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            return sock.getsockname()[1]

    def _write_app(self, body_text):
        app_dir = self.root_dir / "will" / "app1"
        app_dir.mkdir(parents=True, exist_ok=True)
        (app_dir / "package.json").write_text(
            json.dumps(
                {
                    "name": "app1",
                    "version": "1.0.0",
                    "type": "module",
                    "sandboxSite": {"entry": "server.js"},
                }
            ),
            encoding="utf-8",
        )
        (app_dir / "server.js").write_text(
            "\n".join(
                [
                    "import { createServer } from 'node:http';",
                    "const host = process.env.HOST ?? '127.0.0.1';",
                    "const port = Number.parseInt(process.env.PORT ?? '3000', 10);",
                    "createServer((req, res) => {",
                    "  res.writeHead(200, { 'content-type': 'application/json' });",
                    f"  res.end(JSON.stringify({{ ok: true, body: {json.dumps(body_text)}, url: req.url, basePath: process.env.SITE_BASE_PATH }}));",
                    "}).listen(port, host);",
                ]
            ),
            encoding="utf-8",
        )

    def test_watch_add_reload_and_remove(self):
        self.host_process = subprocess.Popen(
            [*CLI, "--config", str(self.config_path), "start"],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

        wait_json(f"http://127.0.0.1:{self.host_port}/_sandbox/health")

        self._write_app("v1")
        payload = wait_json(f"http://127.0.0.1:{self.host_port}/will/app1/hello")
        self.assertEqual(payload["body"], "v1")
        self.assertEqual(payload["basePath"], "/will/app1")

        self._write_app("v2")
        started = time.time()
        latest = None
        while time.time() - started < 20:
            latest = wait_json(f"http://127.0.0.1:{self.host_port}/will/app1/hello")
            if latest["body"] == "v2":
                break
            time.sleep(0.2)
        self.assertIsNotNone(latest)
        self.assertEqual(latest["body"], "v2")

        listing = subprocess.run(
            [*CLI, "--config", str(self.config_path), "list"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(listing.returncode, 0, listing.stderr)
        apps = json.loads(listing.stdout)
        self.assertEqual(len(apps), 1)
        self.assertEqual(apps[0]["path"], "will/app1")

        shutil.rmtree(self.root_dir / "will")

        started = time.time()
        gone = False
        while time.time() - started < 10:
            try:
                urlopen(f"http://127.0.0.1:{self.host_port}/will/app1")
            except Exception:
                gone = True
                break
            time.sleep(0.2)
        self.assertTrue(gone)


if __name__ == "__main__":
    unittest.main()
