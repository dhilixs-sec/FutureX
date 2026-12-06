import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import Anomaly, Incident, RecoveryHistory, Service, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user


router = APIRouter(prefix="/reports", tags=["reports"])


def report_data(db: Session, owner_id: str):
    incidents = db.scalars(select(Incident).where(Incident.owner_id == owner_id).order_by(Incident.created_at.desc())).all()
    return {
        "generated_at": datetime.now(timezone.utc),
        "summary": {
            "services": len(db.scalars(select(Service.id).where(Service.owner_id == owner_id)).all()),
            "incidents": len(incidents),
            "open_incidents": sum(item.status != "resolved" for item in incidents),
            "anomalies": len(db.scalars(select(Anomaly.id).where(Anomaly.owner_id == owner_id)).all()),
            "simulated_recoveries": len(db.scalars(select(RecoveryHistory.id).where(RecoveryHistory.owner_id == owner_id)).all()),
        },
        "incidents": incidents,
    }


@router.get("")
def get_report(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return report_data(db, user.id)


@router.get("/incidents.csv")
def export_incidents(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    incidents = db.scalars(select(Incident).where(Incident.owner_id == user.id).order_by(Incident.created_at.desc())).all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "title", "severity", "status", "service_id", "created_at", "updated_at", "description"])
    for item in incidents:
        writer.writerow([item.id, item.title, item.severity, item.status, item.service_id or "", item.created_at.isoformat(), item.updated_at.isoformat(), item.description])
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=sentinel-incidents.csv"})
