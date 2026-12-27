from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    """Error yang dikembalikan ke frontend sebagai {error: {code, message}}."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


async def api_error_handler(_request: Request, error: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status_code,
        content={"error": {"code": error.code, "message": error.message}},
    )


def _first_validation_message(errors: list[dict]) -> str:
    prefix = "Value error, "
    for item in errors:
        message = str(item.get("msg", ""))
        if message.startswith(prefix):
            return message[len(prefix):]
    return "Invalid request data."


async def validation_error_handler(
    _request: Request, error: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": _first_validation_message(list(error.errors())),
            }
        },
    )
