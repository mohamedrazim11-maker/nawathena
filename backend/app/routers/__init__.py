from app.routers.admin import router as admin_router
from app.routers.auth import router as auth_router
from app.routers.properties import router as properties_router
from app.routers.users import router as users_router

__all__ = [
    "admin_router",
    "auth_router",
    "properties_router",
    "users_router",
]
