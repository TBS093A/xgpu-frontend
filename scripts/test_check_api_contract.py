"""Tests for check_api_contract.py: python3 -m unittest discover -s scripts -p 'test_*.py'"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import check_api_contract as cac  # noqa: E402

OPENAPI = {
    "paths": {
        "/jobs": {"get": {}, "post": {}},
        "/jobs/{job_id}": {"get": {}},
        "/jobs/{job_id}/cancel": {"post": {}},
        "/jobs/workloads": {"get": {}},
        "/projects/{project_id}/members": {"get": {}, "post": {}},
        "/projects/{project_id}/members/{user_id}": {"delete": {}},
        "/users/me": {"get": {}},
    }
}


class ContractCheck(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "src/services").mkdir(parents=True)
        (self.root / "openapi.json").write_text(json.dumps(OPENAPI))

    def tearDown(self):
        self.tmp.cleanup()

    def scan(self, source: str, exceptions=None):
        (self.root / "src/services/api.js").write_text(source)
        return cac.scan(self.root / "src", cac.Contract(OPENAPI), exceptions or {})

    def test_a_call_to_a_missing_endpoint_is_an_error(self):
        report = self.scan("export const f = () => client.get('/jobs/archive/all');")
        self.assertEqual([(c.method, c.path) for c in report.errors], [("GET", "/jobs/archive/all")])

    def test_the_wrong_method_is_an_error(self):
        report = self.scan("export const f = (id) => client.delete(`/jobs/${id}`);")
        self.assertEqual([(c.method, c.path) for c in report.errors], [("DELETE", "/jobs/{}")])

    def test_helpers_item_paths_and_multiline_calls_resolve(self):
        report = self.scan(
            "const { create, update, remove, ...resource } = createResource('/jobs');\n"
            "const memberPath = (p, u) => `/projects/${encodeURIComponent(p)}/members/${u}`;\n"
            "export const api = {\n"
            "  cancel: (id) => client.post(`${resource.itemPath(id)}/cancel`),\n"
            "  drop: (p, u) => client.delete(memberPath(p, u)),\n"
            "  submit: (body, key) => postOnce(\n    '/jobs',\n    body,\n    key,\n  ),\n"
            "  me: () => client.get('/users/me?fields=all'),\n"
            "};\n"
        )
        self.assertEqual(report.errors, [])
        self.assertEqual(report.unresolved, [])
        self.assertEqual(
            sorted((c.method, c.path) for c in report.checked),
            [("DELETE", "/projects/{}/members/{}"), ("GET", "/users/me"),
             ("POST", "/jobs"), ("POST", "/jobs/{}/cancel")],
        )

    def test_destructured_crud_verbs_are_not_reported(self):
        report = self.scan("const { create, update, remove, ...resource } = createResource('/jobs');")
        self.assertEqual(report.resource_info, [])
        report = self.scan("const resource = createResource('/jobs');")
        self.assertEqual(len(report.resource_info), 1)
        self.assertIn("PUT /jobs/{}", report.resource_info[0])

    def test_a_resource_without_a_list_endpoint_is_an_error(self):
        report = self.scan("const resource = createResource('/archives');")
        self.assertEqual(len(report.resource_errors), 1)

    def test_a_dynamic_segment_matches_a_fixed_one(self):
        report = self.scan("export const f = (kind) => client.get(`/jobs/${kind}`);")
        self.assertEqual(report.errors, [])
        self.assertEqual(report.checked[0].matched, "/jobs/{}")

    def test_unknown_bases_are_unresolved_not_errors(self):
        report = self.scan("export const f = (path) => client.get(path);")
        self.assertEqual(report.errors, [])
        self.assertEqual(len(report.unresolved), 1)

    def test_comments_are_ignored(self):
        report = self.scan("// client.get('/nope')\n/* client.post('/nope') */\n")
        self.assertEqual(report.checked, [])

    def test_exit_codes_for_exceptions(self):
        (self.root / "src/services/api.js").write_text("export const f = () => client.get('/legacy');")
        script = str(HERE / "check_api_contract.py")
        exc = self.root / "exceptions.json"

        def run():
            return subprocess.run(
                [sys.executable, script, "--openapi", str(self.root / "openapi.json"),
                 "--src", str(self.root / "src"), "--exceptions", str(exc)],
                capture_output=True, text=True,
            )

        self.assertEqual(run().returncode, 1)
        exc.write_text(json.dumps({"GET /legacy": "removed in the backend, the UI drops it next"}))
        self.assertEqual(run().returncode, 0)
        exc.write_text(json.dumps({"GET /legacy": "x", "GET /gone": "nothing calls this any more"}))
        result = run()
        self.assertEqual(result.returncode, 1)
        self.assertIn("GET /gone", result.stdout)


if __name__ == "__main__":
    unittest.main()
