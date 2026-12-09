from app.insights.anthropic_ai import AnthropicInsightProvider
from app.insights.base import InsightContext, InsightProvider
from app.insights.rules import RuleBasedInsightProvider

_PROVIDERS: dict[str, InsightProvider] = {
    "rules": RuleBasedInsightProvider(),
    "anthropic": AnthropicInsightProvider(),
}


def get_insight_provider(name: str) -> InsightProvider:
    """Return the configured provider (INSIGHTS_PROVIDER): "rules" (default) or "anthropic".

    The AI provider only receives aggregated, non-personal metrics and falls back to the rules
    engine on any error.
    """
    return _PROVIDERS.get(name, _PROVIDERS["rules"])


__all__ = ["InsightContext", "InsightProvider", "get_insight_provider"]
