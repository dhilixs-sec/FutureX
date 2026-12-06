from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import Incident, IncidentTimeline, Service, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.schemas import IncidentCreate, IncidentUpdate, TimelineCreate


router = APIRouter(prefix="/incidents", tags=["incidents"])
VALID_SEVERITIES = {"critical", "high", "medium", "low"}
VALID_STATUSES = {"open", "investigating", "mitigated", "resolved"}


def owned_incident(db: Session, owner_id: str, incident_id: str) -> Incident:
    incident = db.scalar(select(Incident).where(Incident.id == incident_id, Incident.owner_id == owner_id))
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.get("")
def list_incidents(search: str = "", status: str | None = None, severity: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(Incident).where(Incident.owner_id == user.id)
    if search.strip():
        query = query.where(Incident.title.ilike(f"%{search.strip()}%"))
    if status:
        query = query.where(Incident.status == status)
    if severity:
        query = query.where(Incident.severity == severity)
    return db.scalars(query.order_by(Incident.created_at.desc())).all()


@router.post("", status_code=201)
def create_incident(payload: IncidentCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if payload.severity not in VALID_SEVERITIES:
        raise HTTPException(status_code=422, detail="Unsupported severity")
    if payload.service_id and not db.scalar(select(Service.id).where(Service.id == payload.service_id, Service.owner_id == user.id)):
        raise HTTPException(status_code=404, detail="Service not found")
    incident = Incident(owner_id=user.id, **payload.model_dump())
    db.add(incident)
    db.flush()
    db.add(IncidentTimeline(incident_id=incident.id, actor=user.full_name or user.email, message="Incident created"))
    db.commit()
    db.refresh(incident)
    return incident


@router.get("/{incident_id}")
def get_incident(incident_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    incident = owned_incident(db, user.id, incident_id)
    timeline = db.scalars(select(IncidentTimeline).where(IncidentTimeline.incident_id == incident.id).order_by(IncidentTimeline.created_at)).all()
    service = db.get(Service, incident.service_id) if incident.service_id else None
    return {"incident": incident, "service": service, "timeline": timeline}


@router.patch("/{incident_id}")
def update_incident(incident_id: str, payload: IncidentUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    incident = owned_incident(db, user.id, incident_id)
    values = payload.model_dump(exclude_unset=True)
    if "severity" in values and values["severity"] not in VALID_SEVERITIES:
        raise HTTPException(status_code=422, detail="Unsupported severity")
    if "status" in values and values["status"] not in VALID_STATUSES:
        raise HTTPException(status_code=422, detail="Unsupported incident status")
    for key, value in values.items():
        setattr(incident, key, value)
    incident.updated_at = datetime.now(timezone.utc)
    if "status" in values:
        db.add(IncidentTimeline(incident_id=incident.id, actor=user.full_name or user.email, message=f"Status changed to {values['status']}"))
    db.commit()
    db.refresh(incident)
    return incident


@router.post("/{incident_id}/timeline", status_code=201)
def add_timeline(incident_id: str, payload: TimelineCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    incident = owned_incident(db, user.id, incident_id)
    entry = IncidentTimeline(incident_id=incident.id, actor=user.full_name or user.email, message=payload.message)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
