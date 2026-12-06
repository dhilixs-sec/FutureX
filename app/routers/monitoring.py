from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import InfrastructureMetric, OperationalLog, Service, SystemEvent, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user


router = APIRouter(prefix="/monitoring", tags=["monitoring"])


class MetricInput(BaseModel):
    metric_name: str = Field(min_length=1, max_length=80)
    value: float
    unit: str = Field(default="", max_length=32)
    service_id: str | None = None


class LogInput(BaseModel):
    level: str = Field(default="info", max_length=24)
    message: str = Field(min_length=1, max_length=8000)
    service_id: str | None = None


class EventInput(BaseModel):
    event_type: str = Field(min_length=1, max_length=80)
    details: dict = Field(default_factory=dict)
    service_id: str | None = None


def verify_service(db: Session, owner_id: str, service_id: str | None) -> None:
    if service_id and not db.scalar(select(Service.id).where(Service.id == service_id, Service.owner_id == owner_id)):
        raise HTTPException(status_code=404, detail="Service not found")


@router.get("/metrics")
def list_metrics(metric: str | None = None, limit: int = 100, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(InfrastructureMetric).where(InfrastructureMetric.owner_id == user.id)
    if metric:
        query = query.where(InfrastructureMetric.metric_name == metric)
    records = db.scalars(query.order_by(InfrastructureMetric.recorded_at.desc()).limit(max(1, min(limit, 500)))).all()
    return {"data": records, "source_note": "Each record reports its own source. No live collector is configured by default."}


@router.post("/metrics", status_code=201)
def record_metric(payload: MetricInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    verify_service(db, user.id, payload.service_id)
    record = InfrastructureMetric(owner_id=user.id, source="manual", **payload.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/logs")
def list_logs(search: str = "", limit: int = 100, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(OperationalLog).where(OperationalLog.owner_id == user.id)
    if search:
        query = query.where(OperationalLog.message.ilike(f"%{search.strip()}%"))
    return db.scalars(query.order_by(OperationalLog.created_at.desc()).limit(max(1, min(limit, 500)))).all()


@router.post("/logs", status_code=201)
def record_log(payload: LogInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    verify_service(db, user.id, payload.service_id)
    record = OperationalLog(owner_id=user.id, source="manual", **payload.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/events")
def list_events(limit: int = 100, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(SystemEvent).where(SystemEvent.owner_id == user.id).order_by(SystemEvent.created_at.desc()).limit(max(1, min(limit, 500)))).all()


@router.post("/events", status_code=201)
def record_event(payload: EventInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    verify_service(db, user.id, payload.service_id)
    record = SystemEvent(owner_id=user.id, source="manual", **payload.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record
