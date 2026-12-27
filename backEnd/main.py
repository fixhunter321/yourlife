from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import contextmanager
from routers.auth import router as auth_router
from routers.transactions import router as transactions_router
from routers.chat import router as chat_router
from contextlib import asynccontextmanager
from routers.chat import router as chat_router
from services.gemini_service import close_gemini_client, init_gemini_client
from fastapi.middleware.cors import CORSMiddleware
from config import get_settings
app = FastAPI()
settings=get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().frontend_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(transactions_router)
app.include_router(chat_router)

@app.get("/")
def root():
    return {
        "message": "YourLife API is running"
    }


@app.get("/health")
def health():
    return {
        "status": "ok"
    }
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_gemini_client(timeout_ms=30_000)
    yield
    await close_gemini_client()