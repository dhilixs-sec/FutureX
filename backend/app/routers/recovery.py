from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import Incident, InfrastructureMetric, RecoveryAction, RecoveryHistory, RecoveryVerification, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.schemas import RecoveryActionCreate, RecoveryRun


router = APIRouter(prefix="/recovery", tags=["recovery"])


def latest_metrics(db: Session, owner_id: str) -> dict:
    records = db.scalars(select(InfrastructureMetric).where(InfrastructureMetric.owner_id == owner_id).order_by(InfrastructureMetric.recorded_at.desc()).limit(30)).all()
    return {item.metric_name: {"value": item.value, "unit": item.unit, "source": item.source, "recorded_at": item.recorded_at.isoformat()} for item in records}


@router.get("/actions")
def list_actions(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(RecoveryAction).where(RecoveryAction.owner_id == user.id).order_by(RecoveryAction.created_at.desc())).all()


@router.post("/actions", status_code=201)
def create_action(payload: RecoveryActionCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if payload.incident_id and not db.scalar(select(Incident.id).where(Incident.id == payload.incident_id, Incident.owner_id == user.id)):
        raise HTTPException(status_code=404, detail="Incident not found")
    action = RecoveryAction(owner_id=user.id, **payload.model_dump())
    db.add(action)
    db.commit()
    db.refresh(action)
    return action


@router.post("/actions/{action_id}/execute", status_code=201)
def execute_simulation(action_id: str, payload: RecoveryRun, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    action = db.scalar(select(RecoveryAction).where(RecoveryAction.id == action_id, RecoveryAction.owner_id == user.id))
    if action is None:
        raise HTTPException(status_code=404, detail="Recovery action not found")
    if action.requires_approval and not payload.approved:
        raise HTTPException(status_code=409, detail="Approval is required before simulation")
    snapshot = latest_metrics(db, user.id)
    history = RecoveryHistory(owner_id=user.id, action_id=action.id, status="simulated", before_metrics=snapshot, after_metrics=snapshot, simulated=True)
    db.add(history)
    db.flush()
    verification = RecoveryVerification(owner_id=user.id, history_id=history.id, result="not_verified", details={"note": "Simulated workflow only; no infrastructure operation was executed and no post-action live measurement was taken."})
    db.add(verification)
    db.commit()
    db.refresh(history)
    db.refresh(verification)
    return {"history": history, "verification": verification, "notice": "SIMULATION ONLY. No infrastructure was changed."}


@router.get("/history")
def history(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(RecoveryHistory).where(RecoveryHistory.owner_id == user.id).order_by(RecoveryHistory.created_at.desc())).all()


@router.get("/verification")
def verifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(RecoveryVerification).where(RecoveryVerification.owner_id == user.id).order_by(RecoveryVerification.created_at.desc())).all()
