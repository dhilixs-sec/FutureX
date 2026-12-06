# Project Sentinel

Project Sentinel is a connected React/Vite and FastAPI application backed by SQLAlchemy. SQLite is the local default; production startup requires PostgreSQL and a non-placeholder signing key.

## Local Development

1. In `backend`, install dependencies and configure the environment:

   ```powershell
   cd backend
   python -m pip install -r requirements.txt
   Copy-Item .env.example .env
   ```

2. Run the migration and API:

   ```powershell
   alembic upgrade head
   uvicorn app.main:app --reload
   ```

   API health: `http://localhost:8000/health`  
   API docs: `http://localhost:8000/docs`

3. In `frontend`, configure and start Vite:

   ```powershell
   cd frontend
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```

   The frontend uses `VITE_API_BASE_URL` and defaults to `http://localhost:8000/api`.

## Configuration

Set `DATABASE_URL` to a PostgreSQL connection string for production, for example `postgresql+psycopg://user:password@host:5432/sentinel`. Set a strong random `SECRET_KEY`. AI analysis uses an OpenAI-compatible Chat Completions endpoint configured by `AI_PROVIDER`, `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL`. Do not commit `.env` files.

No infrastructure monitoring collector is bundled. Metrics, logs, and events submitted through the API are labelled `manual`; their presence is not represented as live monitoring. Without AI credentials, AI endpoints store an explicit demonstration notice and do not claim to have generated an analysis. Recovery actions only create simulated audit records and never invoke infrastructure APIs.

## Tests

From the workspace root:

```powershell
python -m unittest discover -s backend/tests -v
```
