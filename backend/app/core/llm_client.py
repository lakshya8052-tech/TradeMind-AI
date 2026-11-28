"""Unified LLM client with priority: GEMINI_API_KEY -> GROQ_API_KEY -> OPENAI_API_KEY."""
import asyncio
import json
import logging
import os
import time
from typing import Any, Dict, Optional, Tuple

from app.core.config import settings

logger = logging.getLogger(__name__)
_provider_cooldown_until: Dict[str, float] = {}


def _get_key(name: str) -> str:
    return (os.getenv(name, "") or getattr(settings, name, "") or "").strip()


def get_available_providers() -> list[str]:
    """Return configured LLM providers in priority order."""
    providers = []
    if _get_key("GEMINI_API_KEY") or _get_key("GOOGLE_API_KEY"):
        providers.append("gemini")
    if _get_key("GROQ_API_KEY"):
        providers.append("groq")
    if _get_key("OPENAI_API_KEY"):
        providers.append("openai")
    return providers


def _extract_json(text: str) -> Optional[Dict[str, Any]]:
    """Extract first valid JSON object from LLM text output."""
    if not text:
        return None
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}") + 1
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(cleaned[start:end])
    except json.JSONDecodeError:
        return None


def _call_gemini(system_prompt: str, user_prompt: str, temperature: float, max_tokens: int) -> Optional[str]:
    api_key = _get_key("GEMINI_API_KEY") or _get_key("GOOGLE_API_KEY")
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(api_version="v1beta"),
        )
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=temperature,
                max_output_tokens=max_tokens,
                response_mime_type="application/json",
            ),
        )
        return response.text
    except Exception as e:
        logger.warning(f"Gemini call failed: {e}")
        return None


def _call_groq(system_prompt: str, user_prompt: str, temperature: float, max_tokens: int) -> Optional[str]:
    api_key = _get_key("GROQ_API_KEY")
    if not api_key:
        return None
    try:
        from groq import Groq

        client = Groq(api_key=api_key)
        response = client.chat.completions.create(
            model=settings.GROQ_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )
        return response.choices[0].message.content
    except Exception as e:
        logger.warning(f"Groq call failed: {e}")
        return None


def _call_openai(system_prompt: str, user_prompt: str, temperature: float, max_tokens: int) -> Optional[str]:
    api_key = _get_key("OPENAI_API_KEY")
    if not api_key:
        return None
    try:
        from openai import OpenAI

        client = OpenAI(api_key=api_key, max_retries=0, timeout=12.0)
        response = client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )
        return response.choices[0].message.content
    except Exception as e:
        msg = str(e)
        if "insufficient_quota" in msg or "credit_balance_exhausted" in msg or "429" in msg:
            _provider_cooldown_until["openai"] = time.time() + 300
        logger.warning(f"OpenAI call failed: {e}")
        return None


_PROVIDER_CALLERS = {
    "gemini": _call_gemini,
    "groq": _call_groq,
    "openai": _call_openai,
}


async def generate_structured_json(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.15,
    max_tokens: int = 900,
) -> Tuple[Optional[Dict[str, Any]], str]:
    """
    Call the highest-priority configured LLM provider and return (parsed_json, provider_name).
    Falls through to next configured provider on failure, or returns (None, "deterministic-fallback").
    """
    providers = get_available_providers()
    if not providers:
        return None, "deterministic-fallback"

    loop = asyncio.get_running_loop()
    now = time.time()
    for provider in providers:
        if _provider_cooldown_until.get(provider, 0) > now:
            continue
        caller = _PROVIDER_CALLERS[provider]
        try:
            raw_text = await loop.run_in_executor(
                None, caller, system_prompt, user_prompt, temperature, max_tokens
            )
            parsed = _extract_json(raw_text or "")
            if parsed is not None:
                return parsed, provider
        except Exception as e:
            logger.warning(f"Provider {provider} failed unexpectedly: {e}")

    return None, "deterministic-fallback"
