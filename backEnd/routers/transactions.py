from datetime import date
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from config import Settings, get_settings

router = APIRouter(
    prefix="/transactions",
    tags=["Transactions"],
)


class TransactionItem(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    amount: int = Field(gt=0)
    category_id: UUID
    price_source: Literal["manual", "ai_estimate"] = "manual"


class TransactionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    transaction_date: date
    source: Literal["manual", "receipt"]
    items: list[TransactionItem] = Field(min_length=1, max_length=100)


def get_bearer_token(
    authorization: str = Header(default=""),
) -> str:
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Token autentikasi tidak ditemukan.",
        )

    token = authorization.removeprefix("Bearer ").strip()

    if not token:
        raise HTTPException(
            status_code=401,
            detail="Token tidak valid.",
        )

    return token


async def verify_user(token: str, settings: Settings) -> dict:
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(
            status_code=500,
            detail="Konfigurasi Supabase belum lengkap.",
        )

    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/user"
    headers = {
        "apikey": settings.supabase_anon_key,
        "Authorization": f"Bearer {token}",
    }

    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(url, headers=headers)

    if response.status_code != 200:
        raise HTTPException(
            status_code=401,
            detail="Sesi login tidak valid atau sudah kedaluwarsa.",
        )

    return response.json()


@router.get("/categories")
async def list_categories(
    token: str = Depends(get_bearer_token),
    settings: Settings = Depends(get_settings),
):
    user = await verify_user(token, settings)
    if not user.get("id"):
        raise HTTPException(
            status_code=401,
            detail="Identitas pengguna tidak ditemukan.",
        )

    base_url = settings.supabase_url.rstrip("/")
    headers = {
        "apikey": settings.supabase_anon_key,
        "Authorization": f"Bearer {token}",
    }

    async with httpx.AsyncClient(timeout=20) as client:
        # Pastikan kategori bawaan user sudah diinisialisasi bila belum ada
        await client.post(
            f"{base_url}/rest/v1/rpc/initialize_my_categories",
            headers=headers,
            json={},
        )
        resp = await client.get(
            f"{base_url}/rest/v1/categories",
            headers=headers,
            params={
                "select": "id,name,category_key,is_default,sort_order",
                "order": "sort_order.asc,name.asc",
            },
        )

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Gagal mengambil daftar kategori.",
                "supabase_error": resp.text,
            },
        )

    return {
        "success": True,
        "data": resp.json(),
    }


@router.post("")
async def create_transaction(
    payload: TransactionCreate,
    token: str = Depends(get_bearer_token),
    settings: Settings = Depends(get_settings),
):
    user = await verify_user(token, settings)
    user_id = user.get("id")

    if not user_id:
        raise HTTPException(
            status_code=401,
            detail="Identitas pengguna tidak ditemukan.",
        )

    rows = [
        {
            "user_id": user_id,
            "category_id": str(item.category_id),
            "amount": item.amount,
            "description": f"{payload.title} - {item.name}".strip(" -"),
            "transaction_date": payload.transaction_date.isoformat(),
            "input_method": payload.source,
        }
        for item in payload.items
    ]

    headers = {
        "apikey": settings.supabase_anon_key,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    url = f"{settings.supabase_url.rstrip('/')}/rest/v1/transactions"

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            url,
            headers=headers,
            json=rows,
        )

    if response.status_code >= 400:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Gagal menyimpan transaksi.",
                "supabase_error": response.text,
            },
        )

    saved_rows = response.json()
    total = sum(item.amount for item in payload.items)

    return {
        "success": True,
        "message": "Transaksi berhasil disimpan.",
        "total_amount": total,
        "data": saved_rows,
    }


@router.post("/receipt/preview")
async def receipt_preview(
    token: str = Depends(get_bearer_token),
    settings: Settings = Depends(get_settings),
):
    await verify_user(token, settings)

    raise HTTPException(
        status_code=503,
        detail=(
            "Fitur OCR belum dikonfigurasi. "
            "Hubungkan penyedia OCR terlebih dahulu."
        ),
    )