from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.models import User
from app.database.session import get_db
from app.dependencies.auth import get_current_user
from app.schemas import SettingsUpdate


router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("")
def get_settings(user: User = Depends(get_current_user)):
    return {"display_name": user.full_name, "email": user.email, "ai_provider_configured": bool(settings.ai_provider and settings.ai_api_key)}


@router.patch("")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if payload.display_name is not None:
        user.full_name = payload.display_name.strip()
    db.commit()
    db.refresh(user)
    return get_settings(user)
