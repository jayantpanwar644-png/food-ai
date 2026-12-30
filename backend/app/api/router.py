from fastapi import APIRouter

from app.api.routes.auth import router as auth_router
from app.api.routes.health import router as health_router
from app.api.routes.organizations import router as organizations_router
from app.api.routes.platform_reviews import router as platform_reviews_router
from app.api.routes.food_platform import (
    allocations_router,
    donations_router,
    matches_router,
    platform_food_router,
    requests_router,
    requirements_router,
)
from app.api.routes.media import router as media_router

api_router = APIRouter(prefix="/api")
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(organizations_router)
api_router.include_router(platform_reviews_router)
api_router.include_router(donations_router)
api_router.include_router(requirements_router)
api_router.include_router(requests_router)
api_router.include_router(allocations_router)
api_router.include_router(matches_router)
api_router.include_router(platform_food_router)
api_router.include_router(media_router)
