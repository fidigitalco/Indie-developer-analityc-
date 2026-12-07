from datetime import date

import pytest

from app.periods import Period, PeriodError, iter_buckets, resolve_period

TODAY = date(2026, 3, 15)


def test_presets():
    assert resolve_period("today", None, None, TODAY) == Period(TODAY, TODAY)
    assert resolve_period("7d", None, None, TODAY) == Period(date(2026, 3, 9), TODAY)
    assert resolve_period("30d", None, None, TODAY).days == 30
    assert resolve_period("this_month", None, None, TODAY) == Period(date(2026, 3, 1), TODAY)
    assert resolve_period("last_month", None, None, TODAY) == Period(date(2026, 2, 1), date(2026, 2, 28))


def test_previous_period_has_equal_length_and_is_adjacent():
    p = Period(date(2026, 3, 1), date(2026, 3, 10))
    prev = p.previous()
    assert prev == Period(date(2026, 2, 19), date(2026, 2, 28))
    assert prev.days == p.days


def test_custom_validation():
    with pytest.raises(PeriodError):
        resolve_period("custom", None, None, TODAY)
    with pytest.raises(PeriodError):
        resolve_period("custom", date(2026, 3, 2), date(2026, 3, 1), TODAY)


def test_buckets_cover_period_without_gaps():
    p = Period(date(2026, 1, 28), date(2026, 3, 3))
    assert iter_buckets(p, "month") == [date(2026, 1, 1), date(2026, 2, 1), date(2026, 3, 1)]
    weeks = iter_buckets(p, "week")
    assert weeks[0] == date(2026, 1, 26) and all(w.weekday() == 0 for w in weeks)
