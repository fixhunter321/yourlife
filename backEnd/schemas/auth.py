from pydantic import BaseModel, field_validator, model_validator

from services.validation import (
    validate_display_name,
    validate_email,
    validate_password,
)


class RegisterRequest(BaseModel):
    email: str
    password: str
    confirm_password: str | None = None
    display_name: str | None = None

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return validate_email(value)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return validate_password(value)

    @field_validator("display_name")
    @classmethod
    def check_display_name(cls, value: str | None) -> str | None:
        return validate_display_name(value)

    @model_validator(mode="after")
    def check_confirmation(self) -> "RegisterRequest":
        if self.confirm_password is not None and self.confirm_password != self.password:
            raise ValueError("Passwords do not match.")
        return self


class RegisterResponse(BaseModel):
    user_id: str
    email: str
    display_name: str | None = None
    needs_email_confirmation: bool
    message: str


class CurrentUserResponse(BaseModel):
    user_id: str
    email: str | None = None
    display_name: str | None = None
