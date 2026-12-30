"""RailGuard AI ML & analytics research package (baseline)."""

from dataclasses import dataclass
from typing import Literal

__version__ = "0.2.0"
DATA_PROVENANCE_DEFAULT: Literal["synthetic"] = "synthetic"


@dataclass(frozen=True)
class ModelProvenance:
    """Explicit provenance tag required for all analytics and model outputs."""

    data_source_type: Literal["synthetic", "authorized"]
    validated_for_field_use: bool = False
    notes: str = "Research baseline; independent engineering validation required."

    def __post_init__(self) -> None:
        if self.data_source_type == "synthetic" and self.validated_for_field_use:
            raise ValueError("Synthetic-trained models cannot be marked validated for field use.")
