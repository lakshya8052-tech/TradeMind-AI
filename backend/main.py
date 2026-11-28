"""TradeMind AI — FastAPI Backend Entry Point."""
import asyncio
import logging
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

from app.core.config import settings
from app.core.llm_client import get_available_providers
from app.routes.api import router as api_router
from app.routes.market import get_market_indices, router as market_router

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    async def _warm_market_cache():
        try:
            await get_market_indices(refresh=False)
            logger.info("Initial Indian market indices & NSE breadth cache warmed.")
        except Exception as exc:
            logger.warning(f"Background cache warm-up skipped: {exc}")

    task = asyncio.create_task(_warm_market_cache())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.API_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
app.include_router(market_router)


@app.get("/health")
def health_check():
    providers = get_available_providers()
    return {
        "status": "healthy",
        "service": "trademind-ai-backend",
        "llm_providers": providers,
        "active_provider": providers[0] if providers else "deterministic-fallback",
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host=settings.HOST, port=settings.PORT, reload=True)
