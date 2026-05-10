import http.server
import json
import os
import shutil
import socket
import socketserver
import subprocess
import tempfile
import threading
import time
import unittest
import zipfile
from pathlib import Path
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[2]
CLI = ["npx", "tsx", "src/cli.ts"]


class S3CompatibleHandler(http.server.BaseHTTPRequestHandler):
    archive_path = None

    def do_GET(self):
        if self.path != "/reviewed-apps/submissions/will-app1.zip":
            self.send_response(404)
            self.end_headers()
            return

        data = Path(self.archive_path).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        return


def wait_http(url, timeout=15):
    started = time.time()
    while time.time() - started < timeout:
        try:
            with urlopen(url) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
            continue
        time.sleep(0.2)
    raise TimeoutError(url)


class InstallFlowTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = Path(tempfile.mkdtemp(prefix="sandstorm-full-"))
        self.host_port = self._free_port()
        self.s3_port = self._free_port()
        self.data_dir = self.tmpdir / "data"
        self.root_dir = self.tmpdir / "apps"
        self.bundle_dir = self.tmpdir / "bundle"
        self.bundle_dir.mkdir(parents=True, exist_ok=True)
        self.archive_path = self.tmpdir / "will-app1.zip"
        self._build_zip()
        S3CompatibleHandler.archive_path = str(self.archive_path)
        self.s3_server = socketserver.TCPServer(("127.0.0.1", self.s3_port), S3CompatibleHandler)
        self.s3_thread = threading.Thread(target=self.s3_server.serve_forever, daemon=True)
        self.s3_thread.start()
        self.host_process = None
        self.host_stdout = None
        self.host_stderr = None

    def tearDown(self):
        if self.host_process is not None:
            self.host_process.terminate()
            try:
                self.host_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.host_process.kill()
        self.s3_server.shutdown()
        self.s3_server.server_close()
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _env(self):
        env = os.environ.copy()
        env.update(
            {
                "SS_HOST": "127.0.0.1",
                "SS_PORT": str(self.host_port),
                "SS_DATA_DIR": str(self.data_dir),
                "SS_ROOT_DIR": str(self.root_dir),
                "SS_S3_ENDPOINT": f"http://127.0.0.1:{self.s3_port}",
                "SS_S3_ACCESS_KEY": "key",
                "SS_S3_SECRET_KEY": "secret",
                "SS_S3_REGION": "us-east-1",
                "SS_S3_FORCE_PATH_STYLE": "true",
                "SS_APP_PORT_START": str(self.host_port + 100),
            }
        )
        return env

    def _free_port(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            return sock.getsockname()[1]

    def _build_zip(self):
        package_json = {
            "name": "reviewed-app",
            "version": "1.0.0",
            "type": "module",
            "sandboxSite": {"entry": "server.js"},
        }
        server_js = """import { createServer } from 'node:http';
const host = process.env.HOST ?? '127.0.0.1';
const port = Number.parseInt(process.env.PORT ?? '3000', 10);
createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: true, url: req.url, basePath: process.env.SITE_BASE_PATH }));
}).listen(port, host);
"""

        with zipfile.ZipFile(self.archive_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("reviewed-app/", "")
            zf.writestr("reviewed-app/package.json", json.dumps(package_json))
            zf.writestr("reviewed-app/server.js", server_js)

    def _run_cli(self, *args):
        return subprocess.run(
            [*CLI, *args],
            cwd=ROOT,
            env=self._env(),
            capture_output=True,
            text=True,
        )

    def test_full_install_list_status_remove_flow(self):
        self.host_process = subprocess.Popen(
            [*CLI, "start"],
            cwd=ROOT,
            env=self._env(),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        self.host_stdout = self.host_process.stdout
        self.host_stderr = self.host_process.stderr

        try:
            wait_http(f"http://127.0.0.1:{self.host_port}/_sandbox/health")
        except Exception as exc:
            stderr = ""
            if self.host_process.stderr is not None:
                try:
                    stderr = self.host_process.stderr.read()
                except Exception:
                    stderr = ""
            raise AssertionError(f"host failed to start: {exc}\n{stderr}") from exc

        install = self._run_cli(
            "install",
            "--path",
            "will/app1",
            "--bucket",
            "reviewed-apps",
            "--object-key",
            "submissions/will-app1.zip",
        )
        host_err = ""
        if self.host_stderr is not None:
            try:
                host_err = self.host_stderr.read()
            except Exception:
                host_err = ""
        self.assertEqual(
            install.returncode,
            0,
            f"install stderr: {install.stderr}\ninstall stdout: {install.stdout}\nhost stderr: {host_err}",
        )
        install_json = json.loads(install.stdout)
        self.assertEqual(install_json["record"]["path"], "will/app1")

        with urlopen(f"http://127.0.0.1:{self.host_port}/will/app1/hello") as response:
            payload = json.loads(response.read().decode("utf-8"))
        self.assertEqual(payload["url"], "/hello")
        self.assertEqual(payload["basePath"], "/will/app1")

        listing = self._run_cli("list")
        self.assertEqual(listing.returncode, 0, listing.stderr)
        listing_json = json.loads(listing.stdout)
        self.assertEqual(len(listing_json), 1)

        status = self._run_cli("status", "--path", "will/app1")
        self.assertEqual(status.returncode, 0, status.stderr)
        status_json = json.loads(status.stdout)
        self.assertEqual(status_json["status"], "running")

        remove = self._run_cli("remove", "--path", "will/app1")
        self.assertEqual(remove.returncode, 0, remove.stderr)
        remove_json = json.loads(remove.stdout)
        self.assertTrue(remove_json["removed"])

        failed = None
        try:
            urlopen(f"http://127.0.0.1:{self.host_port}/will/app1")
        except Exception as exc:
            failed = exc
        self.assertIsNotNone(failed)


if __name__ == "__main__":
    unittest.main()
