import importlib.util
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from security import validate_runtime_config
from main import should_seed_demo_users


class AuthRoutesImportTests(unittest.TestCase):
    def test_google_oauth_imports_requests_module(self):
        os.environ.setdefault("DB_HOST", "localhost")
        os.environ.setdefault("DB_USER", "postgres")
        os.environ.setdefault("DB_NAME", "skillpilot")
        os.environ.setdefault("DB_PASSWORD", "postgres")
        module_path = Path(__file__).resolve().parent / "auth_routes.py"
        spec = importlib.util.spec_from_file_location("auth_routes_under_test", module_path)
        self.assertIsNotNone(spec)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertTrue(hasattr(module, "requests"))

    def test_development_allows_sqlite_fallback(self):
        with patch.dict(os.environ, {"ENVIRONMENT": "development"}, clear=True):
            self.assertEqual(validate_runtime_config(), "sqlite")

    def test_production_requires_required_config(self):
        with patch.dict(os.environ, {"ENVIRONMENT": "production"}, clear=True):
            with self.assertRaises(ValueError):
                validate_runtime_config()

    def test_demo_seed_guard_is_disabled_in_production(self):
        with patch.dict(os.environ, {"ENVIRONMENT": "production"}, clear=True):
            self.assertFalse(should_seed_demo_users())

        with patch.dict(os.environ, {"ENVIRONMENT": "development"}, clear=True):
            self.assertTrue(should_seed_demo_users())


if __name__ == "__main__":
    unittest.main()
