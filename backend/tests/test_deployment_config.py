import json
from pathlib import Path
import unittest

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]


class TestDeploymentConfig(unittest.TestCase):
    def test_render_yaml_is_valid_and_matches_production_hardening(self) -> None:
        render_path = REPO_ROOT / "render.yaml"
        self.assertTrue(render_path.exists(), "render.yaml must exist at repo root")

        parsed = yaml.safe_load(render_path.read_text(encoding="utf-8"))
        self.assertIsInstance(parsed, dict)
        services = parsed.get("services")
        self.assertIsInstance(services, list)
        self.assertEqual(len(services), 1)

        svc = services[0]
        self.assertEqual(svc.get("type"), "web")
        self.assertEqual(svc.get("runtime"), "python")
        self.assertEqual(svc.get("rootDir"), "backend")
        self.assertEqual(svc.get("healthCheckPath"), "/api/health")
        self.assertIn("pip install -r requirements.txt", svc.get("buildCommand", ""))

        start_cmd = svc.get("startCommand", "")
        self.assertIn("uvicorn app.main:app", start_cmd)
        self.assertIn("--workers 1", start_cmd)
        self.assertIn("--proxy-headers", start_cmd)
        self.assertIn("--forwarded-allow-ips", start_cmd)
        self.assertNotIn('--forwarded-allow-ips="*"', start_cmd)

        env_map = {item["key"]: item for item in svc.get("envVars", [])}
        self.assertEqual(env_map["APP_ENV"].get("value"), "production")
        self.assertEqual(env_map["AI_PROVIDER"].get("value"), "gemini")
        self.assertEqual(env_map["TRUST_PROXY_HEADERS"].get("value"), "true")

        for secret_key in (
            "GEMINI_API_KEY",
            "SUPABASE_URL",
            "SUPABASE_SERVICE_ROLE_KEY",
            "CLIENT_TOKEN_SECRET",
            "CORS_ORIGINS",
        ):
            self.assertIn(secret_key, env_map)
            self.assertEqual(env_map[secret_key].get("sync"), False)
            self.assertNotIn("value", env_map[secret_key])

    def test_vercel_json_is_valid_and_configures_vite_spa_rewrites(self) -> None:
        vercel_path = REPO_ROOT / "frontend" / "vercel.json"
        self.assertTrue(vercel_path.exists(), "frontend/vercel.json must exist")

        parsed = json.loads(vercel_path.read_text(encoding="utf-8"))
        self.assertEqual(parsed.get("framework"), "vite")
        self.assertEqual(parsed.get("installCommand"), "npm ci")
        self.assertEqual(parsed.get("buildCommand"), "npm run build")
        self.assertEqual(parsed.get("outputDirectory"), "dist")

        rewrites = parsed.get("rewrites", [])
        self.assertTrue(
            any(r.get("source") == "/(.*)" and r.get("destination") == "/index.html" for r in rewrites),
            "vercel.json must rewrite all routes to /index.html for SPA refresh support",
        )


if __name__ == "__main__":
    unittest.main()
