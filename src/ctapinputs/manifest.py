"""Display projection of a resolved CTAP v1 job manifest."""

import json
from typing import Literal

from jsonschema import ValidationError
from pydantic import BaseModel, field_validator

from .model import project_instances, validate_document


class Call(BaseModel):
    operation: str
    funAtSet: int
    args: dict

    @field_validator("operation")
    @classmethod
    def validate_operation(cls, value: str) -> str:
        if value.startswith("ctap:CTAP_"):
            raise ValueError("CTAP operation IDs omit the MATLAB CTAP_ prefix")
        return value


class StepSet(BaseModel):
    id: str
    qcSet: int
    save: bool
    calls: list[Call]


class InstanceSource(BaseModel):
    kind: Literal["raw", "checkpoint", "external"]
    instanceId: str | None = None
    stepSetId: str | None = None


class Instance(BaseModel):
    id: str | None = None
    pipeline: str | None = None
    source: InstanceSource = InstanceSource(kind="raw")
    analysisRoot: str
    stepSets: list[StepSet]


class Plan(BaseModel):
    instances: list[Instance]
    cases: list[str]


class Job(BaseModel):
    format: Literal["ctap-job"]
    schemaVersion: Literal[1]
    plan: Plan


def display_plan(data: bytes) -> Plan:
    """Read display metadata from either a resolved manifest or an unbound design."""
    document = json.loads(data)
    if not isinstance(document, dict) or "plan" in document or "design" not in document:
        return Job.model_validate(document).plan
    try:
        validate_document(document)
        design = document["design"]
        return Plan.model_validate(
            {
                "instances": project_instances(design),
                "cases": design.get("cases", []),
            }
        )
    except (ValidationError, KeyError) as exc:
        raise ValueError(f"Invalid CTAP design: {exc}") from exc
