# MaPera Backend (`backend/`)

> **Status: Early Scaffold (Optional)**
> MaPera is currently **100% offline-first** — all ledger data, calculations, encryption, and backups live locally inside `apps/web`. This directory is a minimal FastAPI scaffold reserved for potential future server-side features and is **not required** to run or build MaPera.

## Stack

- **FastAPI** (`0.129.2`) + **Uvicorn** (`0.41.0`)
- **SQLAlchemy** (`2.0.46`) + **Alembic** (`1.18.4`) + `psycopg2-binary`
- **Pydantic** (`2.12.5`) + `python-dotenv`

## Structure

```text
backend/
├── app/
│   ├── main.py          # FastAPI app instance with GET /health
│   ├── core/config.py   # Configuration placeholder
│   ├── db/
│   │   ├── base.py      # SQLAlchemy declarative base placeholder
│   │   └── session.py   # DB session placeholder
│   ├── models/          # ORM models (empty)
│   ├── routers/         # API routers (empty)
│   └── schemas/         # Pydantic schemas (empty)
└── requirements.txt     # Pinned Python dependencies
```

## Local Setup

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

- **Windows (PowerShell):** `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux:** `source .venv/bin/activate`

Install dependencies and start the development server:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### Current Endpoints

| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `{"status": "ok"}` |
