"""Provas por subprocesso, sem sockets, DNS, .env do host ou credenciais."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

LAUNCHER = Path(__file__).with_name("preflight.py").resolve()
NODE = sys.argv.pop(1)
RUN = "a" * 32
OTHER = "b" * 32
PROJECT = "qa-" + RUN


def fixture():
    return {
        "version": 1, "runId": RUN, "project": PROJECT,
        "network": PROJECT + "-internal", "volume": PROJECT + "-data",
        "app": "http://127.0.0.1:13901",
        "database": "postgresql://runtime@" + PROJECT + "-db:5432/qa_" + RUN,
        "authIssuer": "http://" + PROJECT + "-auth:9999",
        "storage": "http://" + PROJECT + "-storage:5000",
        "dataApi": "http://" + PROJECT + "-api:3000",
        "smtp": "smtp://" + PROJECT + "-smtp:1025",
        "provider": "http://" + PROJECT + "-simulator:8080",
    }


class Preflight(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.run_dir = Path(tmp.name) / "qoro-qa-integrado" / RUN
        self.run_dir.mkdir(parents=True)

    def invoke(self, manifest=None, *, env=None, cwd=None, node=NODE):
        return subprocess.run(
            [sys.executable, "-I", "-S", str(LAUNCHER), node, RUN, "13901"],
            cwd=cwd or self.run_dir, env=env or {},
            input=json.dumps(fixture() if manifest is None else manifest),
            capture_output=True, text=True, timeout=30,
        )

    def test_accepts_complete_offline_manifest(self):
        result = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("QA-1 OK", result.stdout)

    def test_refuses_inherited_environment_before_node(self):
        for name in ("DATABASE_URL", "NODE_OPTIONS", "HTTPS_PROXY", "VERCEL_ENV", "UNKNOWN_VAR"):
            with self.subTest(name=name):
                result = self.invoke(env={name: "inventado-privado"}, node=str(self.run_dir / "inexistente"))
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("antes de iniciar Node", result.stderr)
                self.assertNotIn("inventado-privado", result.stderr + result.stdout)

    def test_refuses_undeclared_and_cross_run_targets(self):
        cases = [
            ("runId", OTHER), ("project", "qa-" + OTHER), ("network", "qa-" + OTHER + "-internal"),
            ("volume", "qa-" + OTHER + "-data"), ("app", "http://127.0.0.1:13902"),
            ("app", "https://outside.invalid"), ("storage", "file:///x"),
            ("authIssuer", "http://qa-" + OTHER + "-auth:9999"),
            ("provider", "http://127.0.0.1:8888"), ("database", fixture()["database"] + "?host=elsewhere.invalid"),
            ("database", fixture()["database"].replace(RUN, OTHER)), ("dataApi", None),
            ("smtp", "smtp://outside.invalid"), ("secret", "inventado-privado"),
        ]
        for field, value in cases:
            with self.subTest(field=field, value=value):
                result = self.invoke({**fixture(), field: value})
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Manifesto incompat", result.stderr)
                self.assertNotIn(str(value), result.stderr + result.stdout)

    def test_refuses_missing_service(self):
        manifest = fixture()
        del manifest["storage"]
        self.assertNotEqual(self.invoke(manifest).returncode, 0)

    def test_refuses_wrong_directory_and_dotenv_and_worktree(self):
        self.assertNotEqual(self.invoke(cwd=self.run_dir.parent).returncode, 0)
        config = self.run_dir / ".env.local"
        config.touch()
        self.assertNotEqual(self.invoke().returncode, 0)
        config.unlink()
        (self.run_dir.parent / ".git").mkdir()
        self.assertNotEqual(self.invoke().returncode, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
