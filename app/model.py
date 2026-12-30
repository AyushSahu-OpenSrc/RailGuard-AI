"""Dimensionless illustrative trend models. Never use for rail engineering decisions."""
from statistics import mean
from math import sqrt

SCENARIOS = {
    "demo-a": {"name": "Demo specimen A", "component": "Rail sample (virtual)", "values": [0.9, 1.1, 1.0, 1.35, 1.43, 1.65, 1.72, 1.96, 2.12, 2.21, 2.41, 2.59]},
    "demo-b": {"name": "Demo specimen B", "component": "Weld sample (virtual)", "values": [1.2, 1.4, 1.3, 1.5, 1.42, 1.62, 1.51, 1.68, 1.67, 1.78, 1.75, 1.91]},
    "demo-c": {"name": "Demo specimen C", "component": "Rail sample (virtual)", "values": [0.8, 0.92, 1.04, 1.03, 1.2, 1.21, 1.39, 1.32, 1.51, 1.57, 1.62, 1.75]},
}

def fit(values):
    """Ordinary least squares on synthetic, dimensionless samples."""
    x = list(range(1, len(values)+1))
    xm, ym = mean(x), mean(values)
    slope = sum((a-xm)*(b-ym) for a,b in zip(x, values))/sum((a-xm)**2 for a in x)
    intercept = ym - slope*xm
    residual = sqrt(mean([(b-(intercept+slope*a))**2 for a,b in zip(x,values)]))
    return slope, intercept, residual

def forecast(values, horizon=4):
    slope, intercept, residual = fit(values)
    out = []
    for i in range(1,horizon+1):
        point = len(values) + i
        estimate = intercept+slope*point
        spread = 2*residual*sqrt(1+i/len(values))
        out.append({"sample": point, "trend": round(estimate,3),
                    "visual_low": round(estimate-spread,3),
                    "visual_high": round(estimate+spread,3)})
    return out

def evaluate(values):
    train, holdout = values[:-3], values[-3:]
    predicted = forecast(train,3)
    errors = [p["trend"]-a for p,a in zip(predicted,holdout)]
    baseline = [train[-1]-a for a in holdout]
    def metric(e):
        return {"mae": round(mean([abs(i) for i in e]),4),
                "rmse": round(sqrt(mean([i*i for i in e])),4)}
    return {"training_samples": len(train), "holdout_samples": len(holdout),
            "linear_trend": metric(errors), "persistence": metric(baseline),
            "status": "synthetic evaluation only"}

def analysis_packet(scenario, horizon=4):
    vals=scenario["values"]
    return {
        "name": scenario["name"], "component": scenario["component"],
        "source": "synthetic", "unit": "dimensionless toy trend index",
        "observations": [{"sample":i+1,"trend":v} for i,v in enumerate(vals)],
        "forecast": forecast(vals,horizon), "evaluation": evaluate(vals),
        "workflow": [
            {"step":"Data review","status":"Synthetic fixture loaded"},
            {"step":"Model run","status":"Illustrative linear trend computed"},
            {"step":"Limitations","status":"No physical or field validation"},
            {"step":"Human review","status":"Required before research claims"},
        ],
        "notice":"Illustration only. Not a physical crack-growth model, safety threshold, maintenance recommendation, or railway operational tool.",
    }
