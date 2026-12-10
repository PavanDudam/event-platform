import pytest
from pydantic import ValidationError

from app.schemas.form_schema import FormSchema
from app.services.form_validation import validate

LOCKED = [
    {"key": "full_name", "type": "text", "label": "Full Name"},
    {"key": "email", "type": "email", "label": "Email"},
]

FORM = {
    "fields": [
        {"key": "full_name", "type": "text", "label": "Full Name", "required": True, "validation": {"min_length": 2}},
        {"key": "email", "type": "email", "label": "Email", "required": True},
        {"key": "phone", "type": "phone", "label": "Phone"},
        {"key": "year", "type": "dropdown", "label": "Year", "required": True, "options": ["1st", "2nd"]},
        {"key": "interests", "type": "checkbox", "label": "Interests", "options": ["AI", "Web"]},
        {"key": "age", "type": "number", "label": "Age", "validation": {"min": 16, "max": 99}},
        {"key": "dob", "type": "date", "label": "Date of birth"},
    ]
}


def test_valid_answers_are_cleaned():
    clean, errors = validate(
        FORM,
        {
            "full_name": "  Ravi K ",
            "email": "Ravi@X.com",
            "phone": "+91 98765-43210",
            "year": "2nd",
            "interests": ["AI"],
            "age": "21",
            "dob": "2004-05-06",
            "injected": "dropped",
        },
    )
    assert errors == {}
    assert clean == {
        "full_name": "Ravi K",
        "email": "ravi@x.com",
        "phone": "+919876543210",
        "year": "2nd",
        "interests": ["AI"],
        "age": 21,
        "dob": "2004-05-06",
    }


def test_errors_per_field():
    _, errors = validate(
        FORM,
        {
            "full_name": "R",
            "email": "nope",
            "phone": "12",
            "year": "5th",
            "interests": ["AI", "AI"],
            "age": 10,
            "dob": "2024-02-30",
        },
    )
    assert set(errors) == {"full_name", "email", "phone", "year", "interests", "age", "dob"}


def test_required_and_optional_empty():
    clean, errors = validate(FORM, {"full_name": "Ravi", "email": "r@x.com", "phone": "", "interests": []})
    assert errors == {"year": "This field is required."}
    assert "phone" not in clean and "interests" not in clean


def test_schema_requires_locked_fields():
    with pytest.raises(ValidationError):
        FormSchema.model_validate({"fields": [LOCKED[0]]})  # email removed
    with pytest.raises(ValidationError):
        FormSchema.model_validate({"fields": [LOCKED[0], {**LOCKED[1], "type": "text"}]})
    form = FormSchema.model_validate({"fields": [*LOCKED, {"key": "x", "type": "text", "label": "X", "locked": True}]})
    assert [f.required for f in form.fields[:2]] == [True, True]  # forced on
    assert form.fields[2].locked is False  # client can't lock fields


def test_schema_field_rules():
    def bad(field):
        with pytest.raises(ValidationError):
            FormSchema.model_validate({"fields": [*LOCKED, field]})

    bad({"key": "year", "type": "dropdown", "label": "Year"})  # no options
    bad({"key": "year", "type": "radio", "label": "Year", "options": ["A", "a"]})  # duplicate
    bad({"key": "Bad Key", "type": "text", "label": "X"})
    bad({"key": "n", "type": "number", "label": "N", "validation": {"min": 5, "max": 1}})
    with pytest.raises(ValidationError):
        FormSchema.model_validate({"fields": [*LOCKED, *LOCKED]})  # duplicate keys

    # Options and rules that don't fit the type are dropped.
    form = FormSchema.model_validate(
        {"fields": [*LOCKED, {"key": "t", "type": "text", "label": "T", "options": ["x"], "validation": {"min": 1}}]}
    )
    assert form.fields[2].options is None and form.fields[2].validation is None
