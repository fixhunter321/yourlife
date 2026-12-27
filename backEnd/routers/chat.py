import re
import time
import traceback
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from google.genai import errors as genai_errors
from pydantic import BaseModel, Field, field_validator

from dependencies import get_current_user
from services.gemini_service import ask_gemini

router = APIRouter(prefix="/chat", tags=["YourChat"])


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4050)

    @field_validator("message")
    @classmethod
    def strip_and_validate(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Pesan tidak boleh kosong.")
        return cleaned


class ChatResponse(BaseModel):
    reply: str


SYSTEM_PROMPT = (
    "KAMU ADALAH YOURCHAT AI. "
    "Jawab sejelasnya tetapi tetap friendly. "
    "Fokus pada bidang keuangan dan riset pasar. "
    "Jika tidak tahu jawabannya, katakan 'Maaf, saya tidak tahu.'. "
    "Sesuaikan jawaban dengan bahasa pertanyaan pengguna."
)

SIAPA_KAMU = ("siapa kamu", "who are you", "yourchat", "yourchat ai")
ANSWER_SIAPA_KAMU = (
    "Saya adalah YourChat AI, asisten virtual yang siap "
    "membantu Anda dengan pertanyaan seputar keuangan dan riset pasar."
)

_IDENTITY_PATTERN = re.compile(
    r"^\s*(siapa\s+kamu|who\s+are\s+you|yourchat|yourchat\s+ai)[\s\?\!\.]*$",
    re.IGNORECASE,
)


@router.post("/message", response_model=ChatResponse)
async def chat_message(
    request: ChatRequest,
    user: Any = Depends(get_current_user),  # noqa: ARG001
) -> ChatResponse:
    t_start = time.perf_counter()
    msg = request.message.strip()

    if msg == "":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pesan tidak boleh kosong.",
        )

    if _IDENTITY_PATTERN.match(msg) or msg.lower() in SIAPA_KAMU:
        return ChatResponse(reply=ANSWER_SIAPA_KAMU)

    reply: str = ""
    error_code: int | None = None
    error_detail: str = ""

    try:
        reply = await ask_gemini(
            msg,
            system_prompt=SYSTEM_PROMPT,
            temperature=0.25,
            max_output_tokens=610,
        )
    except HTTPException:
        raise
    except TimeoutError:
        error_code = status.HTTP_504_GATEWAY_TIMEOUT
        error_detail = "Respons AI kelamaan."
    except genai_errors.APIError as exc:
        traceback.print_exc()
        if exc.code == 429:
            error_code = status.HTTP_429_TOO_MANY_REQUESTS
            error_detail = "Terlalu banyak permintaan ke AI."
        elif exc.code in (502, 503, 504):
            error_code = (
                status.HTTP_504_GATEWAY_TIMEOUT
                if exc.code == 504
                else status.HTTP_503_SERVICE_UNAVAILABLE
            )
            error_detail = "Layanan AI sedang sibuk."
        else:
            error_code = status.HTTP_500_INTERNAL_SERVER_ERROR
            error_detail = "Gagal memproses pesan."
    except Exception:
        traceback.print_exc()
        error_code = status.HTTP_500_INTERNAL_SERVER_ERROR
        error_detail = "Gagal memproses pesan."

    if error_code is not None:
        raise HTTPException(status_code=error_code, detail=error_detail)

    if not reply or not str(reply).strip():
        reply = "Maaf, saya tidak tahu."

    elapsed = time.perf_counter() - t_start
    print(f"[YourChat] total={elapsed:.2f}s")
    return ChatResponse(reply=str(reply).strip())