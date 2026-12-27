from fastapi import APIRouter, Depends

from config import Settings, get_settings
from dependencies import get_current_user
from schemas.auth import CurrentUserResponse, RegisterRequest, RegisterResponse
from services.supabase_auth import delete_user_account, sign_up_with_email

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=RegisterResponse, status_code=201)
async def register(
    payload: RegisterRequest,
    settings: Settings = Depends(get_settings),
) -> RegisterResponse:
    result = await sign_up_with_email(
        settings,
        email=payload.email,
        password=payload.password,
        display_name=payload.display_name,
    )

    message = (
        "Account created. Check your inbox and confirm your email before logging in."
        if result.needs_email_confirmation
        else "Account created. You can log in now."
    )

    return RegisterResponse(
        user_id=result.user_id,
        email=result.email,
        display_name=payload.display_name,
        needs_email_confirmation=result.needs_email_confirmation,
        message=message,
    )


@router.get("/me", response_model=CurrentUserResponse)
async def me(user: dict = Depends(get_current_user)) -> CurrentUserResponse:
    metadata = user.get("user_metadata") or {}
    return CurrentUserResponse(
        user_id=str(user.get("id", "")),
        email=user.get("email"),
        display_name=metadata.get("display_name"),
    )


@router.delete("/account")
async def delete_account(
    user: dict = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    user_id = str(user.get("id") or "")
    if not user_id:
        from errors import ApiError
        raise ApiError(401, "INVALID_TOKEN", "Session user is invalid.")

    await delete_user_account(settings, user_id=user_id)

    return {"message": "Account deleted successfully."}
