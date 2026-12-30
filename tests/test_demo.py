import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.model import SCENARIOS, forecast, evaluate

class DemoTests(unittest.TestCase):
    def setUp(self): self.client=TestClient(app)
    def test_home(self):
        r=self.client.get("/")
        self.assertEqual(r.status_code,200)
        self.assertIn("Research demonstration only",r.text)
    def test_static(self): self.assertEqual(self.client.get("/static/style.css").status_code,200)
    def test_health(self):
        self.assertFalse(self.client.get("/health").json()["engineering_validated"])
    def test_scenarios(self): self.assertEqual(len(self.client.get("/api/scenarios").json()),3)
    def test_analysis(self):
        r=self.client.get("/api/analysis/demo-a?horizon=6")
        self.assertEqual(r.status_code,200); a=r.json()
        self.assertEqual(len(a["forecast"]),6); self.assertEqual(a["source"],"synthetic")
        self.assertIn("Not a physical",a["notice"])
    def test_unknown(self): self.assertEqual(self.client.get("/api/analysis/unknown").status_code,404)
    def test_horizon_bounds(self):
        for v in [0,7,-2,"oops"]:
            self.assertEqual(self.client.get(f"/api/analysis/demo-a?horizon={v}").status_code,422)
    def test_forecast_bounds(self):
        for s in SCENARIOS.values():
            for p in forecast(s["values"],4):
                self.assertLessEqual(p["visual_low"],p["trend"]); self.assertLessEqual(p["trend"],p["visual_high"])
    def test_eval_metrics(self):
        for s in SCENARIOS.values():
            e=evaluate(s["values"]); self.assertEqual(e["holdout_samples"],3)
            self.assertGreaterEqual(e["linear_trend"]["rmse"],e["linear_trend"]["mae"])
    def test_documentation(self): self.assertEqual(self.client.get("/openapi.json").status_code,200)

if __name__=="__main__": unittest.main()
