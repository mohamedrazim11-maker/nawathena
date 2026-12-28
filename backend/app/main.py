from fastapi import FastAPI, HTTPException, status

from app.core.config import settings
from app.database.connection import check_db_connection

app = FastAPI(
    title=settings.APP_NAME,
    debug=settings.DEBUG,
    version="0.1.0",
)


@app.get("/health", tags=["Health"])
def health_check() -> dict[str, str]:
    """Basic application health check."""
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "environment": settings.APP_ENV,
    }


@app.get("/health/db", tags=["Health"])
def database_health_check() -> dict[str, str]:
    """Verify PostgreSQL and PostGIS database connectivity."""
    try:
        return check_db_connection()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database connection failed: {exc}",
        ) from exc
