import httpx

from app.core.config import settings


async def generate_text(prompt: str) -> tuple[str, str, bool]:
    if not settings.ai_provider or not settings.ai_api_key:
        return (
            "Demonstration only. No configured LLM was called, so no analysis or root-cause hypothesis was generated. Configure an AI provider to enable evidence-based recommendations.",
            "demonstration",
            True,
        )
    endpoint = settings.ai_base_url.rstrip("/") + "/chat/completions"
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            endpoint,
            headers={"Authorization": f"Bearer {settings.ai_api_key}"},
            json={"model": settings.ai_model, "messages": [{"role": "user", "content": prompt}], "temperature": 0.2},
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
    return content, settings.ai_provider, False
