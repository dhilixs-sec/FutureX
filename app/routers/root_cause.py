import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import Incident, InfrastructureMetric, RootCauseAnalysis, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.services.ai_service import generate_text


router = APIRouter(prefix="/root-cause", tags=["root-cause"])


@router.get("/{incident_id}")
def list_analyses(incident_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    incident = db.scalar(select(Incident).where(Incident.id == incident_id, Incident.owner_id == user.id))
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    return db.scalars(select(RootCauseAnalysis).where(RootCauseAnalysis.incident_id == incident.id, RootCauseAnalysis.owner_id == user.id).order_by(RootCauseAnalysis.created_at.desc())).all()


@router.post("/{incident_id}/analyze", status_code=201)
async def analyze(incident_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    incident = db.scalar(select(Incident).where(Incident.id == incident_id, Incident.owner_id == user.id))
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    metrics = db.scalars(select(InfrastructureMetric).where(InfrastructureMetric.owner_id == user.id).order_by(InfrastructureMetric.recorded_at.desc()).limit(30)).all()
    evidence = [{"metric": item.metric_name, "value": item.value, "unit": item.unit, "source": item.source} for item in metrics]
    prompt = (
        "Provide a probable root-cause hypothesis for investigation, not a confirmed finding. Clearly separate observed evidence, unknowns, and next checks. "
        "Do not assert causality unsupported by the evidence.\n"
        f"Incident: {incident.title}\nSeverity: {incident.severity}\nDescription: {incident.description}\nRecorded metrics: {evidence}"
    )
    try:
        hypothesis, provider, is_demo = await generate_text(prompt)
    except (httpx.HTTPError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="Configured AI provider request failed") from exc
    record = RootCauseAnalysis(owner_id=user.id, incident_id=incident.id, hypothesis=hypothesis, confidence=0.0, evidence={"metrics": evidence, "provider": provider, "demonstration": is_demo}, confirmed=False)
    db.add(record)
    db.commit()
    db.refresh(record)
    return record
