import os
from typing import Optional

from google import genai
from google.genai import types

try:
    from dotenv import load_dotenv

    load_dotenv()
except Exception:
    pass

_client: Optional[genai.Client] = None
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"


def _resolve_model(model: Optional[str]) -> str:
    raw = (model or "").strip()
    if raw in ("", "GEMINI_MODEL", "DEFAULT_MODEL", "gemini-helium"):
        raw = (os.getenv("GEMINI_MODEL") or "").strip() or DEFAULT_GEMINI_MODEL
    if raw.startswith("models/"):
        raw = raw.removeprefix("models/")
    return raw


def init_gemini_client(timeout_ms: int = 30_000) -> genai.Client:
    """Inisialisasi async/sync client sekali saat aplikasi startup."""
    global _client
    if _client is None:
        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        http_options = types.HttpOptions(timeout=max(timeout_ms, 5_000))
        _client = (
            genai.Client(api_key=api_key, http_options=http_options)
            if api_key
            else genai.Client(http_options=http_options)
        )
    return _client


def get_gemini_client() -> genai.Client:
    if _client is None:
        return init_gemini_client()
    return _client


async def close_gemini_client() -> None:
    """Tutup koneksi async client dengan rapi saat shutdown."""
    global _client
    if _client is not None:
        try:
            await _client.aio.aclose()
        finally:
            _client = None


async def ask_gemini(
    message: str,
    system_prompt: str = "",
    *,
    model: Optional[str] = None,
    temperature: float = 1.20,
    max_output_tokens: int = 615,
) -> str:
    clean_message = (message or "").strip()
    if not clean_message:
        return ""

    client = get_gemini_client()
    resolved_model = _resolve_model(model)

    config = types.GenerateContentConfig(
        system_instruction=(system_prompt or "").strip() or None,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )

    response = await client.aio.models.generate_content(
        model=resolved_model,
        contents=clean_message,
        config=config,
    )

    text = getattr(response, "text", None)
    return text.strip() if isinstance(text, str) else ""