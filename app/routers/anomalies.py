from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import Anomaly, Service, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user


router = APIRouter(prefix="/anomalies", tags=["anomalies"])


class AnomalyInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    severity: str = "medium"
    description: str = ""
    service_id: str | None = None
    evidence: dict = Field(default_factory=dict)


@router.get("")
def list_anomalies(search: str = "", severity: str | None = None, status: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(Anomaly).where(Anomaly.owner_id == user.id)
    if search.strip():
        query = query.where(Anomaly.title.ilike(f"%{search.strip()}%"))
    if severity:
        query = query.where(Anomaly.severity == severity)
    if status:
        query = query.where(Anomaly.status == status)
    return db.scalars(query.order_by(Anomaly.created_at.desc())).all()


@router.post("", status_code=201)
def create_anomaly(payload: AnomalyInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if payload.service_id and not db.scalar(select(Service.id).where(Service.id == payload.service_id, Service.owner_id == user.id)):
        raise HTTPException(status_code=404, detail="Service not found")
    anomaly = Anomaly(owner_id=user.id, source="manual", **payload.model_dump())
    db.add(anomaly)
    db.commit()
    db.refresh(anomaly)
    return anomaly


@router.patch("/{anomaly_id}/status")
def update_status(anomaly_id: str, status: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if status not in {"open", "investigating", "resolved", "dismissed"}:
        raise HTTPException(status_code=422, detail="Unsupported anomaly status")
    anomaly = db.scalar(select(Anomaly).where(Anomaly.id == anomaly_id, Anomaly.owner_id == user.id))
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomaly not found")
    anomaly.status = status
    db.commit()
    db.refresh(anomaly)
    return anomaly
