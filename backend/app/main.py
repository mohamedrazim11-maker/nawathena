from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.database.connection import check_db_connection
from app.routers import (
    admin_router,
    auth_router,
    favourites_router,
    inquiries_router,
    locations_router,
    properties_router,
    search_router,
    subscriptions_router,
    uploads_router,
    users_router,
)

app = FastAPI(
    title=settings.APP_NAME,
    debug=settings.DEBUG,
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(admin_router)
app.include_router(properties_router)
app.include_router(search_router)
app.include_router(locations_router)
app.include_router(uploads_router)
app.include_router(favourites_router)
app.include_router(inquiries_router)
app.include_router(subscriptions_router)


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
