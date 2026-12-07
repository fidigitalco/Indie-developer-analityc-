from app.insights.base import InsightContext, InsightProvider
from app.insights.rules import RuleBasedInsightProvider

_PROVIDERS: dict[str, InsightProvider] = {"rules": RuleBasedInsightProvider()}


def get_insight_provider(name: str) -> InsightProvider:
    """Return the configured provider. Only the deterministic rules engine exists in the MVP.

    To add an AI provider later: implement ``InsightProvider`` (e.g. send the aggregated,
    non-PII ``InsightContext`` to an LLM and validate its JSON output into ``InsightOut``),
    register it here and set ``INSIGHTS_PROVIDER``. Keep the rules provider as a fallback.
    """
    return _PROVIDERS.get(name, _PROVIDERS["rules"])


__all__ = ["InsightContext", "InsightProvider", "get_insight_provider"]
