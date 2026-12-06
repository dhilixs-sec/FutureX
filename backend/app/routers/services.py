from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.models import Service, User
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.schemas import ServiceCreate, ServiceUpdate


router = APIRouter(prefix="/services", tags=["services"])


def owned_service(db: Session, user_id: str, service_id: str) -> Service:
    service = db.scalar(select(Service).where(Service.id == service_id, Service.owner_id == user_id))
    if service is None:
        raise HTTPException(status_code=404, detail="Service not found")
    return service


@router.get("")
def list_services(search: str = "", db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(Service).where(Service.owner_id == user.id)
    if search.strip():
        query = query.where(Service.name.ilike(f"%{search.strip()}%"))
    return db.scalars(query.order_by(Service.created_at.desc())).all()


@router.post("", status_code=201)
def create_service(payload: ServiceCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    service = Service(owner_id=user.id, **payload.model_dump())
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


@router.patch("/{service_id}")
def update_service(service_id: str, payload: ServiceUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    service = owned_service(db, user.id, service_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(service, key, value)
    db.commit()
    db.refresh(service)
    return service


@router.delete("/{service_id}", status_code=204)
def delete_service(service_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(owned_service(db, user.id, service_id))
    db.commit()
    return Response(status_code=204)
