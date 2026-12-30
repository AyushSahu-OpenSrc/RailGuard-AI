# RailGuard AI — research demonstrator v0.1
PS 07: Defect Growth Propagation Analysis in Rails and Welds.

This initial software foundation uses fictional, **dimensionless** time-series records, an illustrative linear trend model, chronological holdout evaluation, and a human-review dashboard. It does NOT contain a validated physical model, real track records, safety thresholds, or any control integration. It is not affiliated with Indian Railways and must not be used for real railway maintenance/safety decisions.

## Start on Windows / Google Antigravity
1. Open the repository folder in Antigravity.
2. In its terminal: `py -m venv .venv`
3. Activate: `.venv\Scripts\activate`
4. Install: `python -m pip install -r requirements.txt -r requirements-dev.txt`
5. Test: `python -m unittest discover -s tests -v`
6. Run: `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`
7. Open http://127.0.0.1:8000 .

Linux/macOS: use `python3 -m venv .venv` and `source .venv/bin/activate`.

## Demo features
- Three virtual specimens; selectable forecast horizons.
- Real API calculation of toy trends, illustrative spread and holdout MAE/RMSE.
- Read-only backend, report download, local demo review flag.
- Responsive dashboard and documented API at /docs.
- No network connections to railway systems, external agents or sensitive data.

## Deploy
Use a single Python web service from the Git repository. Install `pip install -r requirements.txt` and start with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Health check: /health.
No paid services or database needed at this demo stage. Deployment is pending until GitHub and Render access are configured.

## Roadmap
See docs/ROADMAP.md and AGENTS.md. Engineering validation, official challenge specifications, secure storage/authentication, representative authorized data, and independent human oversight are prerequisites for later research. The 0.1 demonstration does not finish the 16-phase project.
