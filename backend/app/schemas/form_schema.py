"""The registration form definition stored in events.form_schema (ARCHITECTURE.md sections 6 and 12)."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import strip_or_none

FieldType = Literal["text", "textarea", "email", "phone", "number", "dropdown", "radio", "checkbox", "date"]
OPTION_TYPES = {"dropdown", "radio", "checkbox"}
LENGTH_TYPES = {"text", "textarea"}

# Always present and required: they back the promoted registration columns.
LOCKED_FIELDS = {"full_name": "text", "email": "email"}
MAX_FIELDS = 30
MAX_OPTIONS = 50


class FieldValidation(BaseModel):
    min_length: int | None = Field(default=None, ge=0, le=5000)
    max_length: int | None = Field(default=None, ge=1, le=5000)
    min: float | None = None
    max: float | None = None

    @model_validator(mode="after")
    def _ranges(self) -> "FieldValidation":
        if self.min_length is not None and self.max_length is not None and self.min_length > self.max_length:
            raise ValueError("Minimum length can't be more than the maximum.")
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("Minimum can't be more than the maximum.")
        return self


class FormFieldDef(BaseModel):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    type: FieldType
    label: str = Field(min_length=1, max_length=120)
    required: bool = False
    locked: bool = False
    placeholder: str | None = Field(default=None, max_length=120)
    options: list[str] | None = None
    validation: FieldValidation | None = None

    @field_validator("label", "placeholder", mode="before")
    @classmethod
    def _strip(cls, v: object) -> object:
        return strip_or_none(v)

    @model_validator(mode="after")
    def _type_rules(self) -> "FormFieldDef":
        if self.type in OPTION_TYPES:
            options = [o.strip() for o in self.options or []]
            if not options:
                raise ValueError("Add at least one option.")
            if any(not o or len(o) > 100 for o in options):
                raise ValueError("Options must be 1 to 100 characters.")
            if len({o.lower() for o in options}) != len(options):
                raise ValueError("Options must be unique.")
            if len(options) > MAX_OPTIONS:
                raise ValueError(f"At most {MAX_OPTIONS} options.")
            self.options = options
        else:
            self.options = None
        # Drop rules that don't apply to this type, so a type change can't leave stale limits.
        if self.validation:
            v = self.validation
            if self.type not in LENGTH_TYPES:
                v.min_length = v.max_length = None
            if self.type != "number":
                v.min = v.max = None
            if all(x is None for x in (v.min_length, v.max_length, v.min, v.max)):
                self.validation = None
        return self


class FormSchema(BaseModel):
    version: Literal[1] = 1
    fields: list[FormFieldDef] = Field(min_length=1, max_length=MAX_FIELDS)

    @model_validator(mode="after")
    def _form_rules(self) -> "FormSchema":
        keys = [f.key for f in self.fields]
        if len(set(keys)) != len(keys):
            raise ValueError("Each field needs a unique key.")
        by_key = {f.key: f for f in self.fields}
        for key, type_ in LOCKED_FIELDS.items():
            field = by_key.get(key)
            if field is None or field.type != type_:
                raise ValueError(f"The '{key}' field can't be removed or changed.")
            field.required = field.locked = True
        for f in self.fields:
            if f.key not in LOCKED_FIELDS:
                f.locked = False  # only the server decides what is locked
        return self
