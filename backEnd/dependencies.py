from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi import Depends
from config import get_settings
from services.supabase_auth import get_user_by_token

security = HTTPBearer()


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> dict:
    token = credentials.credentials
    settings = get_settings()
    return await get_user_by_token(settings, token)