"""Map CTAP function names and v1 operation IDs to their wire spelling."""


def canonical_operation(operation: str) -> str:
    if operation.startswith("ctap:CTAP_"):
        return "ctap:" + operation.removeprefix("ctap:CTAP_")
    return operation


def operation_for_function(name: str) -> str:
    return canonical_operation("ctap:" + name)
