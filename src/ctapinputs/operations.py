"""Map MATLAB function names to CTAP operation IDs."""


def operation_for_function(name: str) -> str:
    return "ctap:" + name.removeprefix("CTAP_")
