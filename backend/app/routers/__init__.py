from app.routers.admin import router as admin_router
from app.routers.auth import router as auth_router
from app.routers.favourites import router as favourites_router
from app.routers.inquiries import router as inquiries_router
from app.routers.locations import router as locations_router
from app.routers.properties import router as properties_router
from app.routers.search import router as search_router
from app.routers.subscriptions import router as subscriptions_router
from app.routers.uploads import router as uploads_router
from app.routers.users import router as users_router

__all__ = [
    "admin_router",
    "auth_router",
    "favourites_router",
    "inquiries_router",
    "locations_router",
    "properties_router",
    "search_router",
    "subscriptions_router",
    "uploads_router",
    "users_router",
]
