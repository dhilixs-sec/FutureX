from pydantic import BaseModel, ConfigDict, Field


class UserCreate(BaseModel):
    email: str = Field(min_length=5, max_length=320)
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(default="", max_length=160)


class UserLogin(BaseModel):
    email: str
    password: str


class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class ServiceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    environment: str = Field(default="Development", max_length=80)
    endpoint: str = Field(default="", max_length=500)


class ServiceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    environment: str | None = Field(default=None, max_length=80)
    endpoint: str | None = Field(default=None, max_length=500)
    status: str | None = Field(default=None, max_length=40)


class IncidentCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    description: str = ""
    severity: str = "medium"
    service_id: str | None = None


class IncidentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = None
    severity: str | None = None
    status: str | None = None


class TimelineCreate(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class InsightRequest(BaseModel):
    kind: str = "operational_summary"
    incident_id: str | None = None
    prompt: str = Field(default="Summarize current operational signals and suggest next steps.", max_length=4000)


class RecoveryActionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    incident_id: str | None = None
    requires_approval: bool = True


class RecoveryRun(BaseModel):
    approved: bool = False


class SettingsUpdate(BaseModel):
    display_name: str | None = Field(default=None, max_length=160)
