import pathlib
import sys
import unittest

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import generate_api_types  # noqa: E402


class TestGenerateApiTypes(unittest.TestCase):
    def test_schema_to_ts_handles_openapi_31_unions_refs_and_arrays(self):
        self.assertEqual(generate_api_types.schema_to_ts({"anyOf": [{"type": "string"}, {"type": "null"}]}), "string | null")
        self.assertEqual(generate_api_types.schema_to_ts({"$ref": "#/components/schemas/ServerSchema"}), "ServerSchema")
        self.assertEqual(generate_api_types.schema_to_ts({"type": "array", "items": {"type": "integer"}}), "number[]")
        self.assertEqual(generate_api_types.schema_to_ts({"type": "string", "enum": ["ONLINE", "OFFLINE"]}), '"ONLINE" | "OFFLINE"')

    def test_render_dts_outputs_interfaces_and_api_paths(self):
        spec = {
            "openapi": "3.1.0",
            "paths": {"/servers": {"get": {}}, "/jobs": {"post": {}}},
            "components": {
                "schemas": {
                    "ServerStatus": {"type": "string", "enum": ["ONLINE", "OFFLINE"]},
                    "ServerResponse": {
                        "type": "object",
                        "required": ["id", "name"],
                        "properties": {
                            "id": {"type": "integer"},
                            "name": {"type": "string"},
                            "desktop_version": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                        },
                    },
                }
            },
        }
        dts = generate_api_types.render_dts(spec)
        self.assertIn("export interface ServerResponse {", dts)
        self.assertIn("  id: number;", dts)
        self.assertIn("  desktop_version?: string | null;", dts)
        self.assertIn('export type ServerStatus = "ONLINE" | "OFFLINE";', dts)
        self.assertIn('  | "/servers";', dts)


if __name__ == "__main__":
    unittest.main()
