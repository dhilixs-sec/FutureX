from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database.models import Anomaly, Incident, InfrastructureMetric, Service, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user


router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary")
def summary(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    count = lambda model, *filters: db.scalar(select(func.count()).select_from(model).where(model.owner_id == user.id, *filters)) or 0
    latest = db.scalars(select(InfrastructureMetric).where(InfrastructureMetric.owner_id == user.id).order_by(InfrastructureMetric.recorded_at.desc()).limit(12)).all()
    return {
        "services": count(Service),
        "open_incidents": count(Incident, Incident.status != "resolved"),
        "open_anomalies": count(Anomaly, Anomaly.status == "open"),
        "metric_records": count(InfrastructureMetric),
        "metrics": [dict(metric=record.metric_name, value=record.value, unit=record.unit, source=record.source, recorded_at=record.recorded_at) for record in latest],
        "monitoring_mode": "recorded_data_only" if latest else "no_data",
    }
