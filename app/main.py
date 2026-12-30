from pathlib import Path
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.model import SCENARIOS, analysis_packet

ROOT=Path(__file__).resolve().parent
app=FastAPI(title="RailGuard AI Research Demo", version="0.1.0",
    description="Synthetic-only educational dashboard; not validated for railway operations.")
app.mount("/static", StaticFiles(directory=ROOT/"static"), name="static")

@app.get("/", include_in_schema=False)
def index():
    return FileResponse(ROOT/"static"/"index.html")

@app.get("/health")
def health():
    return {"status":"ok","mode":"synthetic-demo","engineering_validated":False}

@app.get("/api/scenarios")
def scenarios():
    return [{"id":k,"name":v["name"],"component":v["component"]} for k,v in SCENARIOS.items()]

@app.get("/api/analysis/{scenario_id}")
def analysis(scenario_id: str, horizon: int=Query(4,ge=1,le=6)):
    if scenario_id not in SCENARIOS:
        raise HTTPException(status_code=404,detail="Unknown demo specimen")
    return analysis_packet(SCENARIOS[scenario_id], horizon)
