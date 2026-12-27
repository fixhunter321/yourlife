
from functools import lru_cache
from pathlib import Path
import os

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

load_dotenv(Path(__file__).resolve().parent / ".env")


class Settings(BaseSettings):
    gemini_api_key: str = ""
    gemini_model: str = ""
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    frontend_origins: str = "https://yourlife-frontend.vercel.app/"

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

    def require_supabase(self):
        if not self.supabase_url or not self.supabase_anon_key:
            raise ValueError(
                "Supabase URL atau Anon Key belum dikonfigurasi."
            )

    @property
    def frontend_origin_list(self):
        return [
            origin.strip()
            for origin in self.frontend_origins.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings():
    gemini_api_key=os.getenv("GEMINI_API_KEY", ""),
    gemini_model=os.getenv("GEMINI_MODEL", ""),
    return Settings(
        supabase_url=os.getenv("SUPABASE_URL", "").rstrip("/"),
        supabase_anon_key=os.getenv("SUPABASE_ANON_KEY", ""),
        supabase_service_role_key=os.getenv(
            "SUPABASE_SERVICE_ROLE_KEY", ""
        ),
        frontend_origins=os.getenv(
            "FRONTEND_ORIGINS",
            "http://127.0.0.1:5500",
        ),
    )


