import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import AIInsight, Incident, InfrastructureMetric, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.schemas import InsightRequest
from app.services.ai_service import generate_text


router = APIRouter(prefix="/ai-insights", tags=["ai-insights"])


@router.get("")
def list_insights(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(AIInsight).where(AIInsight.owner_id == user.id).order_by(AIInsight.created_at.desc())).all()


@router.post("/generate", status_code=201)
async def create_insight(payload: InsightRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    context = payload.prompt
    if payload.incident_id:
        incident = db.scalar(select(Incident).where(Incident.id == payload.incident_id, Incident.owner_id == user.id))
        if incident is None:
            raise HTTPException(status_code=404, detail="Incident not found")
        context += f"\nIncident: {incident.title}\nSeverity: {incident.severity}\nStatus: {incident.status}\nDescription: {incident.description}"
    metrics = db.scalars(select(InfrastructureMetric).where(InfrastructureMetric.owner_id == user.id).order_by(InfrastructureMetric.recorded_at.desc()).limit(20)).all()
    if metrics:
        context += "\nRecorded metrics: " + ", ".join(f"{item.metric_name}={item.value}{item.unit} ({item.source})" for item in metrics)
    prompt = "Analyze only the evidence provided. Distinguish observed facts from hypotheses, state uncertainty, and suggest safe next investigative steps. Never state that a hypothesis is confirmed without proof.\n\n" + context
    try:
        content, provider, is_demo = await generate_text(prompt)
    except (httpx.HTTPError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="Configured AI provider request failed") from exc
    record = AIInsight(owner_id=user.id, incident_id=payload.incident_id, kind=payload.kind, content=content, provider=provider, is_demo=is_demo)
    db.add(record)
    db.commit()
    db.refresh(record)
    return record
