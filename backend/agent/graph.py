"""LangGraph-агент на Gemini с инструментами портфеля."""

from __future__ import annotations

import hashlib
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.checkpoint.memory import MemorySaver
from langgraph.prebuilt import create_react_agent

from backend.agent.proxy import llm_client_proxy_kwargs
from backend.agent.state import begin_ui_capture, end_ui_capture, get_ui_actions
from backend.agent.tools import TOOLS
from backend.portfolio import as_of


def _system_prompt() -> str:
    return f"""Ты юридический ассистент рабочего пространства «Право(Обязательства)».
Сегодня: {as_of()}.

Твоя задача — отвечать по портфелю договоров на русском языке, опираясь на инструменты
(list_documents, read_document, find_deadlines, search_corpus, list_priority_actions).
Не выдумывай пункты договора и даты: если не уверен — прочитай документ инструментом.

Когда уместно, вызывай ui_navigate, чтобы открыть нужную панель:
- calendar — вопросы про сроки / «эта неделя»
- actions + card_index — P0/P1/P2 и конкретные действия
- doc + doc_id — карточка конкретного договора

Кратко и по делу. Указывай стороны, номера пунктов и даты из документов.
Если данных нет в корпусе — честно скажи об этом.

Форматируй ответ аккуратным Markdown: короткие абзацы, списки через «- »,
важное выделяй **жирным**. Не используй таблицы и HTML.
"""

_checkpointer = MemorySaver()

MODEL_CANDIDATES: tuple[str, ...] = (
    "gemini-flash-latest",
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
)
DEFAULT_MODEL = MODEL_CANDIDATES[0]

_TOOL_STATUS: dict[str, str] = {
    "list_documents": "Смотрю список договоров…",
    "read_document": "Читаю договор…",
    "find_deadlines": "Ищу сроки…",
    "search_corpus": "Ищу по корпусу документов…",
    "list_priority_actions": "Смотрю приоритетные действия…",
    "ui_navigate": "Открываю панель…",
}

_resolved_models: dict[str, str] = {}


def format_llm_error(exc: Exception) -> str:
    text = str(exc)
    if "RESOURCE_EXHAUSTED" in text or "429" in text:
        return (
            "Исчерпана квота Gemini (429). Подождите 1–2 минуты или проверьте "
            "лимиты в Google AI Studio: https://aistudio.google.com/"
        )
    if "NOT_FOUND" in text or "404" in text:
        return (
            "Модель Gemini недоступна для вашего ключа (404). "
            "Backend пробует gemini-flash-latest и запасные Flash-модели."
        )
    return text


def _cache_key(api_key: str) -> str:
    return hashlib.sha256(api_key.strip().encode("utf-8")).hexdigest()[:32]


def _is_retryable_model_error(exc: Exception) -> bool:
    text = str(exc)
    return any(
        token in text for token in ("NOT_FOUND", "404", "RESOURCE_EXHAUSTED", "429")
    )


def _content_text(content: Any) -> str:
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text") or ""))
            elif isinstance(block, str):
                parts.append(block)
        return "".join(parts)
    return str(content)


def _make_llm(api_key: str, model: str, temperature: float) -> ChatGoogleGenerativeAI:
    return ChatGoogleGenerativeAI(
        model=model,
        google_api_key=api_key,
        temperature=temperature,
        **llm_client_proxy_kwargs(),
    )


def _model_candidates(preferred: str | None = None) -> list[str]:
    ordered = list(MODEL_CANDIDATES)
    if preferred and preferred not in ordered:
        return [preferred, *ordered]
    if preferred and preferred in ordered:
        ordered.remove(preferred)
        ordered.insert(0, preferred)
    return ordered


async def resolve_model(api_key: str, preferred: str | None = None) -> str:
    """Return first model that answers for this API key (cached)."""
    cache = _cache_key(api_key)
    if cache in _resolved_models:
        return _resolved_models[cache]

    last_exc: Exception | None = None
    for candidate in _model_candidates(preferred):
        try:
            llm = _make_llm(api_key, candidate, 0)
            await llm.ainvoke(
                [
                    SystemMessage(content="Ответь одним словом: ok"),
                    HumanMessage(content="ping"),
                ]
            )
            _resolved_models[cache] = candidate
            return candidate
        except Exception as exc:  # noqa: BLE001
            if _is_retryable_model_error(exc):
                last_exc = exc
                continue
            raise

    if last_exc:
        raise last_exc
    raise RuntimeError("Не удалось подобрать модель Gemini")


def build_agent(api_key: str, model: str = DEFAULT_MODEL):
    return create_react_agent(
        _make_llm(api_key, model, 0.2),
        tools=TOOLS,
        prompt=_system_prompt(),
        checkpointer=_checkpointer,
    )


def _last_ai_text(messages: list[Any]) -> str:
    for msg in reversed(messages):
        if isinstance(msg, AIMessage):
            text = _content_text(msg.content).strip()
            if text:
                return text
    return ""


async def run_agent(
    *,
    api_key: str,
    message: str,
    thread_id: str,
    model: str = DEFAULT_MODEL,
) -> dict[str, Any]:
    resolved = await resolve_model(api_key, preferred=model)
    agent = build_agent(api_key, model=resolved)
    token = begin_ui_capture()
    try:
        result = await agent.ainvoke(
            {"messages": [HumanMessage(content=message)]},
            config={"configurable": {"thread_id": thread_id}},
        )
        reply = _last_ai_text(result.get("messages") or [])
        return {
            "reply": reply or "Не удалось сформировать ответ.",
            "ui_actions": get_ui_actions(),
            "thread_id": thread_id,
        }
    finally:
        end_ui_capture(token)


async def stream_agent(
    *,
    api_key: str,
    message: str,
    thread_id: str,
    model: str = DEFAULT_MODEL,
):
    """Yield SSE payloads: status / token / ui / done / error."""
    resolved = await resolve_model(api_key, preferred=model)
    agent = build_agent(api_key, model=resolved)
    token = begin_ui_capture()
    emitted_text = False
    try:
        yield {"type": "status", "text": "Думаю…"}
        async for event in agent.astream_events(
            {"messages": [HumanMessage(content=message)]},
            config={"configurable": {"thread_id": thread_id}},
            version="v2",
        ):
            kind = event.get("event")
            if kind == "on_tool_start":
                name = str(event.get("name") or "")
                yield {
                    "type": "status",
                    "text": _TOOL_STATUS.get(name) or f"Вызываю {name}…",
                }
                continue
            if kind == "on_chat_model_start":
                yield {
                    "type": "status",
                    "text": "Уточняю ответ…" if emitted_text else "Думаю…",
                }
                continue
            if kind != "on_chat_model_stream":
                continue

            chunk = (event.get("data") or {}).get("chunk")
            if chunk is None:
                continue
            text = _content_text(getattr(chunk, "content", None))
            if not text:
                continue
            if not emitted_text:
                yield {"type": "status", "text": ""}
            emitted_text = True
            yield {"type": "token", "text": text}

        for action in get_ui_actions():
            yield {"type": "ui", "action": action}

        if not emitted_text:
            yield {
                "type": "token",
                "text": "Не удалось сформировать ответ. Попробуйте уточнить вопрос.",
            }
        yield {"type": "status", "text": ""}
        yield {"type": "done", "thread_id": thread_id}
    except Exception as exc:  # noqa: BLE001
        yield {"type": "error", "detail": format_llm_error(exc)}
    finally:
        end_ui_capture(token)


async def ping_llm(api_key: str, model: str = DEFAULT_MODEL) -> dict[str, str]:
    resolved = await resolve_model(api_key, preferred=model)
    return {"status": "ok", "model": resolved}
