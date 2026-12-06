import os
import sys
import tempfile
import unittest
from pathlib import Path


_database_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_database_dir.name, 'sentinel-test.db').as_posix()}"
os.environ["SECRET_KEY"] = "test-secret-key-for-integration-only"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from app.main import app
from app.database.session import engine


class SentinelIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client_context = TestClient(app)
        cls.client = cls.client_context.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client_context.__exit__(None, None, None)
        engine.dispose()
        _database_dir.cleanup()

    def register(self, email):
        response = self.client.post("/api/auth/register", json={"email": email, "password": "correct-horse-battery", "full_name": email.split("@")[0]})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["access_token"]

    def test_auth_isolation_incidents_recovery_reports_and_logout(self):
        token_one = self.register("one@example.test")
        token_two = self.register("two@example.test")
        first = {"Authorization": f"Bearer {token_one}"}
        second = {"Authorization": f"Bearer {token_two}"}
        login = self.client.post("/api/auth/login", json={"email": "one@example.test", "password": "correct-horse-battery"})
        self.assertEqual(login.status_code, 200, login.text)

        service = self.client.post("/api/services", headers=first, json={"name": "checkout"})
        self.assertEqual(service.status_code, 201, service.text)
        service_id = service.json()["id"]
        self.assertEqual(self.client.get("/api/services", headers=second).json(), [])
        self.assertEqual(self.client.patch(f"/api/services/{service_id}", headers=second, json={"name": "stolen"}).status_code, 404)

        metric = self.client.post("/api/monitoring/metrics", headers=first, json={"metric_name": "cpu", "value": 71.2, "unit": "%", "service_id": service_id})
        self.assertEqual(metric.status_code, 201, metric.text)
        self.assertEqual(metric.json()["source"], "manual")
        incident = self.client.post("/api/incidents", headers=first, json={"title": "Elevated latency", "severity": "high", "service_id": service_id})
        self.assertEqual(incident.status_code, 201, incident.text)
        incident_id = incident.json()["id"]
        self.assertEqual(self.client.get(f"/api/incidents/{incident_id}", headers=second).status_code, 404)
        self.assertEqual(len(self.client.get(f"/api/incidents/{incident_id}", headers=first).json()["timeline"]), 1)

        anomaly = self.client.post("/api/anomalies", headers=first, json={"title": "CPU spike", "severity": "high", "service_id": service_id})
        self.assertEqual(anomaly.status_code, 201, anomaly.text)
        self.assertEqual(len(self.client.get("/api/anomalies", headers=first, params={"search": "CPU"}).json()), 1)
        insight = self.client.post("/api/ai-insights/generate", headers=first, json={"incident_id": incident_id})
        self.assertTrue(insight.json()["is_demo"])
        self.assertIn("no analysis", insight.json()["content"])
        root_cause = self.client.post(f"/api/root-cause/{incident_id}/analyze", headers=first)
        self.assertEqual(root_cause.status_code, 201, root_cause.text)
        self.assertFalse(root_cause.json()["confirmed"])
        self.assertEqual(root_cause.json()["confidence"], 0.0)
        settings = self.client.patch("/api/settings", headers=first, json={"display_name": "Operator One"})
        self.assertEqual(settings.json()["display_name"], "Operator One")

        action = self.client.post("/api/recovery/actions", headers=first, json={"title": "Restart worker pool", "incident_id": incident_id, "requires_approval": True})
        action_id = action.json()["id"]
        self.assertEqual(self.client.post(f"/api/recovery/actions/{action_id}/execute", headers=first, json={"approved": False}).status_code, 409)
        execution = self.client.post(f"/api/recovery/actions/{action_id}/execute", headers=first, json={"approved": True})
        self.assertEqual(execution.status_code, 201, execution.text)
        self.assertIn("SIMULATION ONLY", execution.json()["notice"])
        self.assertEqual(execution.json()["verification"]["result"], "not_verified", execution.text)

        report = self.client.get("/api/reports", headers=first)
        self.assertEqual(report.status_code, 200)
        self.assertEqual(report.json()["summary"]["incidents"], 1)
        self.assertIn("text/csv", self.client.get("/api/reports/incidents.csv", headers=first).headers["content-type"])
        self.assertEqual(self.client.get("/api/dashboard/summary", headers=first).json()["services"], 1)
        self.assertEqual(self.client.get("/api/dashboard/summary", headers=first).json()["monitoring_mode"], "recorded_data_only")
        self.assertEqual(self.client.get("/api/incidents", headers=second).json(), [])
        self.assertEqual(self.client.get("/api/recovery/verification", headers=second).json(), [])

        self.assertEqual(self.client.post("/api/auth/logout", headers=first).status_code, 204)
        self.assertEqual(self.client.get("/api/services", headers=first).status_code, 401)


if __name__ == "__main__":
    unittest.main()
