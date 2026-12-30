import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.routing import APIRoute

from app.api.routes.health import router as health_router
from app.core.config import Settings
from app.main import app


class HealthRouteTests(unittest.TestCase):
    def test_liveness_route_contract_status_and_body(self) -> None:
        route = next(
            route
            for route in health_router.routes
            if isinstance(route, APIRoute) and route.path == "/health/live"
        )
        body = route.endpoint()

        self.assertEqual(route.status_code, 200)
        self.assertEqual(body, {"status": "ok"})
        self.assertIn("/api/health/live", app.openapi()["paths"])

    def test_readiness_is_not_ready_without_database_configuration(self) -> None:
        settings = Settings(
            database_url=None,
            supabase_jwks_url=None,
            supabase_issuer=None,
            supabase_audience="authenticated",
        )
        with patch("app.api.routes.health.get_settings", return_value=settings):
            with self.assertRaises(HTTPException) as raised:
                health_router.routes[1].endpoint()

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.detail, "database_not_configured")

    def test_readiness_probes_configured_database_and_hides_driver_errors(self) -> None:
        settings = Settings(
            database_url="postgresql+psycopg://user:secret@db.invalid/postgres",
            supabase_jwks_url=None,
            supabase_issuer=None,
            supabase_audience="authenticated",
        )
        with (
            patch("app.api.routes.health.get_settings", return_value=settings),
            patch(
                "app.api.routes.health.probe_database",
                side_effect=RuntimeError("connection string includes secret"),
            ),
        ):
            with self.assertRaises(HTTPException) as raised:
                health_router.routes[1].endpoint()

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.detail, "database_unavailable")

    def test_readiness_returns_ready_only_when_probe_succeeds(self) -> None:
        settings = Settings(
            database_url="postgresql+psycopg://user:secret@db.invalid/postgres",
            supabase_jwks_url=None,
            supabase_issuer=None,
            supabase_audience="authenticated",
        )
        with (
            patch("app.api.routes.health.get_settings", return_value=settings),
            patch("app.api.routes.health.probe_database") as probe,
        ):
            response = health_router.routes[1].endpoint()

        probe.assert_called_once_with(settings.database_url)
        self.assertEqual(response, {"status": "ready", "database": "ok"})


if __name__ == "__main__":
    unittest.main()


if __name__ == "__main__":
    unittest.main()
