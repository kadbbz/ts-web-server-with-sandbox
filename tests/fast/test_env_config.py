import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CLI = ["npx", "tsx", "src/cli.ts"]


class EnvConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = Path(tempfile.mkdtemp(prefix="sandstorm-fast-"))

    def tearDown(self):
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _env(self):
        env = os.environ.copy()
        env.update(
            {
                "SS_HOST": "127.0.0.1",
                "SS_PORT": "3900",
                "SS_DATA_DIR": str(self.tmpdir / "data"),
                "SS_ROOT_DIR": str(self.tmpdir / "apps"),
                "SS_S3_ENDPOINT": "http://127.0.0.1:9999",
                "SS_S3_ACCESS_KEY": "key",
                "SS_S3_SECRET_KEY": "secret",
                "SS_S3_REGION": "us-east-1",
                "SS_S3_FORCE_PATH_STYLE": "true",
                "SS_APP_PORT_START": "4900",
            }
        )
        return env

    def test_list_requires_running_host(self):
        result = subprocess.run(
            [*CLI, "list"],
            cwd=ROOT,
            env=self._env(),
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(result.returncode, 0)

    def test_start_fails_when_required_s3_env_is_missing(self):
        env = self._env()
        env.pop("SS_S3_ENDPOINT")
        result = subprocess.run(
            [*CLI, "list"],
            cwd=ROOT,
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SS_S3_ENDPOINT", result.stderr)

    def test_invalid_path_is_rejected(self):
        result = subprocess.run(
            [
                *CLI,
                "install",
                "--path",
                "../bad",
                "--bucket",
                "demo",
                "--object-key",
                "app.zip",
            ],
            cwd=ROOT,
            env=self._env(),
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(result.returncode, 0)


if __name__ == "__main__":
    unittest.main()
