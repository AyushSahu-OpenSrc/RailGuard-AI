"""Baseline tests for ML provenance invariants."""

import pytest

from railguard_ml import DATA_PROVENANCE_DEFAULT, ModelProvenance, __version__


def test_ml_package_defaults() -> None:
    assert __version__ == "0.2.0"
    assert DATA_PROVENANCE_DEFAULT == "synthetic"


def test_synthetic_model_cannot_claim_field_validation() -> None:
    with pytest.raises(ValueError, match="Synthetic-trained"):
        ModelProvenance(data_source_type="synthetic", validated_for_field_use=True)


def test_default_provenance_is_unvalidated_research() -> None:
    prov = ModelProvenance(data_source_type="synthetic")
    assert prov.validated_for_field_use is False
