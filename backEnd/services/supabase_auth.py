import logging
from dataclasses import dataclass

import httpx

from config import Settings
from errors import ApiError

logger = logging.getLogger(__name__)

REQUEST_TIMEOUT_SECONDS = 15.0


@dataclass
class SignUpResult:
    user_id: str
    email: str
    needs_email_confirmation: bool


def _auth_headers(settings: Settings, access_token: str | None = None) -> dict[str, str]:
    headers = {
        "apikey": settings.supabase_anon_key,
        "Content-Type": "application/json",
    }
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    return headers


def _translate_signup_error(response: httpx.Response) -> ApiError:
    try:
        body = response.json()
    except ValueError:
        body = {}

    error_code = str(body.get("error_code") or "").lower()
    status = response.status_code

    if error_code in {
        "user_already_exists",
        "email_exists",
        "email_already_registered"
    } or status == 409:
        return ApiError(
            409,
            "EMAIL_ALREADY_REGISTERED",
            "This email is already registered. Try logging in."
        )

    if error_code == "weak_password":
        return ApiError(422, "WEAK_PASSWORD", "Password is too weak.")

    if error_code == "email_address_invalid":
        return ApiError(422, "INVALID_EMAIL", "Enter a valid email address.")

    if error_code == "signup_disabled":
        return ApiError(403, "SIGNUP_DISABLED", "Account signup is currently disabled.")

    if error_code in {
        "over_email_send_rate_limit",
        "over_request_rate_limit"
    } or status == 429:
        logger.error(
            "SUPABASE RATE LIMIT | Status: %s | Body: %s",
            status,
            body
        )
        return ApiError(
            429,
            "RATE_LIMITED",
            "Too many attempts. Please try again in a few minutes."
        )

    logger.warning(
        "Unhandled Supabase signup error %s: %s",
        status,
        body
    )
    return ApiError(
        502,
        "AUTH_SERVER_ERROR",
        "Sign up failed because of an authentication server error."
    )



def _admin_headers(settings: Settings) -> dict[str, str]:
    return {
        "apikey": settings.supabase_service_role_key,
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
        "Content-Type": "application/json",
    }


async def _create_confirmed_user_admin(
    settings: Settings,
    *,
    email: str,
    password: str,
    display_name: str | None,
) -> SignUpResult:
    payload: dict = {"email": email, "password": password, "email_confirm": True}
    if display_name:
        payload["user_metadata"] = {"display_name": display_name}

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS) as client:
            response = await client.post(
                f"{settings.supabase_url}/auth/v1/admin/users",
                headers=_admin_headers(settings),
                json=payload,
            )
            logger.info("SUPABASE ADMIN STATUS: %s", response.status_code)
            logger.info("SUPABASE ADMIN BODY: %s", response.text[:1000])
    except httpx.HTTPError as exc:
        logger.error("Supabase admin create user failed: %s", exc)
        raise ApiError(503, "AUTH_SERVER_UNREACHABLE", "The authentication server is unreachable. Please try again shortly.") from exc

    if response.status_code >= 400:
        raise _translate_signup_error(response)

    try:
        user = response.json()
    except ValueError as exc:
        logger.error("Supabase admin create user returned non JSON: %s", response.text[:300])
        raise ApiError(502, "AUTH_BAD_RESPONSE", "Unexpected response from the authentication server.") from exc

    user_id = user.get("id") if isinstance(user, dict) else None
    if not user_id:
        logger.error("Unexpected Supabase admin create user payload: %s", str(user)[:300])
        raise ApiError(502, "AUTH_BAD_RESPONSE", "Unexpected response from the authentication server.")

    return SignUpResult(
        user_id=str(user_id),
        email=str(user.get("email") or email),
        needs_email_confirmation=False,
    )


async def sign_up_with_email(
    settings: Settings,
    *,
    email: str,
    password: str,
    display_name: str | None,
) -> SignUpResult:
    settings.require_supabase()

    logger.info(
        "SIGNUP PATH: %s",
        "ADMIN" if settings.supabase_service_role_key else "PUBLIC"
    )
    if settings.supabase_service_role_key:
        return await _create_confirmed_user_admin(
            settings, email=email, password=password, display_name=display_name
        )

    payload: dict = {"email": email, "password": password}
    if display_name:
        payload["data"] = {"display_name": display_name}

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS) as client:
            response = await client.post(
                f"{settings.supabase_url}/auth/v1/signup",
                headers=_auth_headers(settings),
                json=payload,
            )
    except httpx.HTTPError as exc:
        logger.error("Supabase signup request failed: %s", exc)
        raise ApiError(503, "AUTH_SERVER_UNREACHABLE", "The authentication server is unreachable. Please try again shortly.") from exc

    if response.status_code >= 400:
        raise _translate_signup_error(response)

    try:
        body = response.json()
    except ValueError as exc:
        logger.error("Supabase signup returned non JSON: %s", response.text[:300])
        raise ApiError(502, "AUTH_BAD_RESPONSE", "Unexpected response from the authentication server.") from exc

    # Autoconfirm aktif -> respons berupa session {access_token, user}. Jika verifikasi email
    # diwajibkan -> respons berupa user object langsung (atau {user}).
    user = body.get("user") if isinstance(body, dict) else None
    if user is None:
        user = body

    user_id = user.get("id") if isinstance(user, dict) else None
    if not user_id:
        logger.error("Unexpected Supabase signup payload: %s", str(body)[:300])
        raise ApiError(502, "AUTH_BAD_RESPONSE", "Unexpected response from the authentication server.")

    # Supabase menyamarkan akun yang sudah ada (identities kosong) saat konfirmasi email aktif.
    identities = user.get("identities")
    if isinstance(identities, list) and len(identities) == 0:
        raise ApiError(409, "EMAIL_ALREADY_REGISTERED", "This email is already registered. Try logging in.")

    confirmed = bool(user.get("email_confirmed_at") or user.get("confirmed_at"))

    return SignUpResult(
        user_id=str(user_id),
        email=str(user.get("email") or email),
        needs_email_confirmation=not confirmed,
    )


async def get_user_by_token(settings: Settings, access_token: str) -> dict:
    settings.require_supabase()

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS) as client:
            response = await client.get(
                f"{settings.supabase_url}/auth/v1/user",
                headers=_auth_headers(settings, access_token),
            )
    except httpx.HTTPError as exc:
        logger.error("Supabase /user request failed: %s", exc)
        raise ApiError(503, "AUTH_SERVER_UNREACHABLE", "The authentication server is unreachable. Please try again shortly.") from exc

    if response.status_code in (401, 403):
        raise ApiError(401, "INVALID_TOKEN", "Session is invalid or expired. Please log in again.")
    if response.status_code >= 400:
        logger.warning("Supabase /user error %s: %s", response.status_code, response.text[:300])
        raise ApiError(502, "AUTH_SERVER_ERROR", "Could not verify the session right now.")

    return response.json()


async def delete_user_account(settings: Settings, *, user_id: str) -> None:
    """Delete the authenticated user's Supabase Auth account using the server-only admin key."""
    settings.require_supabase()

    if not settings.supabase_service_role_key:
        raise ApiError(
            503,
            "ADMIN_DELETE_UNAVAILABLE",
            "Account deletion is not configured on the server."
        )

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS) as client:
            response = await client.delete(
                f"{settings.supabase_url}/auth/v1/admin/users/{user_id}",
                headers=_admin_headers(settings),
            )
    except httpx.HTTPError as exc:
        logger.error("Supabase admin delete user failed: %s", exc)
        raise ApiError(
            503,
            "AUTH_SERVER_UNREACHABLE",
            "The authentication server is unreachable. Please try again shortly."
        ) from exc

    if response.status_code in (401, 403):
        logger.error("Supabase admin delete permission failed: %s", response.text[:300])
        raise ApiError(
            503,
            "ADMIN_DELETE_UNAVAILABLE",
            "The server is not authorized to delete accounts."
        )

    if response.status_code >= 400:
        logger.error(
            "Supabase admin delete user failed %s: %s",
            response.status_code,
            response.text[:500]
        )
        raise ApiError(
            502,
            "ACCOUNT_DELETE_FAILED",
            "Supabase could not delete the account. Please try again."
        )
