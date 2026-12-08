"""Display projection of a resolved CTAP v1 job manifest."""

from typing import Literal

from pydantic import BaseModel


class Call(BaseModel):
    operation: str
    funAtSet: int
    args: dict


class StepSet(BaseModel):
    id: str
    qcSet: int
    save: bool
    calls: list[Call]


class Instance(BaseModel):
    analysisRoot: str
    stepSets: list[StepSet]


class Plan(BaseModel):
    instances: list[Instance]
    cases: list[str]


class Job(BaseModel):
    format: Literal["ctap-job"]
    schemaVersion: Literal[1]
    plan: Plan
