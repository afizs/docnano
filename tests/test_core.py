import pytest

from docnano.core import resolve_workers


def test_resolve_workers_auto_and_errors():
    assert resolve_workers(1) == 1
    assert resolve_workers("2") == 2
    assert resolve_workers("auto") >= 1
    with pytest.raises(ValueError):
        resolve_workers(0)
    with pytest.raises(ValueError):
        resolve_workers("nope")
