import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CLI = ["npx", "tsx", "src/cli.ts"]


class YamlConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = Path(tempfile.mkdtemp(prefix="sandstorm-fast-"))
        self.root_dir = self.tmpdir / "apps"
        self.root_dir.mkdir(parents=True, exist_ok=True)
        self.config_path = self.tmpdir / "config.yaml"

    def tearDown(self):
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _write_config(self, lines=None):
        lines = lines or [
            "host: 127.0.0.1",
            "port: 3900",
            f"rootDir: {self.root_dir}",
            f"dataDir: {self.tmpdir / 'data'}",
            "runtime:",
            "  appPortStart: 4900",
            "  scanDebounceMs: 200",
        ]
        self.config_path.write_text("\n".join(lines), encoding="utf-8")

    def test_config_flag_is_required(self):
        result = subprocess.run([*CLI, "start"], cwd=ROOT, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)

    def test_invalid_yaml_is_rejected(self):
        self._write_config(["port: nope"])
        result = subprocess.run(
            [*CLI, "--config", str(self.config_path), "list"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(result.returncode, 0)

    def test_list_requires_running_host(self):
        self._write_config()
        result = subprocess.run(
            [*CLI, "--config", str(self.config_path), "list"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(result.returncode, 0)


if __name__ == "__main__":
    unittest.main()
