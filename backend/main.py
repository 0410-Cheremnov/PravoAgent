"""API PravoAgent: health, портфель, чат-агент, статический frontend."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.agent.proxy import prepare_llm_http

prepare_llm_http()

from backend.agent.graph import format_llm_error, ping_llm, run_agent, stream_agent
from backend.portfolio import get_portfolio

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"

app = FastAPI(title="PravoAgent", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    thread_id: str | None = None


def _require_api_key(x_gemini_api_key: str | None) -> str:
    key = (x_gemini_api_key or "").strip()
    if not key:
        raise HTTPException(
            status_code=401,
            detail="Укажите Gemini API key в заголовке X-Gemini-API-Key (см. Настройки).",
        )
    return key


def _sse(data: dict[str, Any]) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "pravo-agent"}


@app.get("/api/health/llm")
async def health_llm(
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
) -> dict[str, str]:
    key = _require_api_key(x_gemini_api_key)
    try:
        return await ping_llm(key)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=400,
            detail=f"Gemini недоступен: {format_llm_error(exc)}",
        ) from exc


@app.get("/api/portfolio")
async def portfolio() -> dict[str, Any]:
    return get_portfolio()


@app.post("/api/chat")
async def chat(
    body: ChatRequest,
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
) -> dict[str, Any]:
    key = _require_api_key(x_gemini_api_key)
    thread_id = (body.thread_id or "").strip() or str(uuid.uuid4())
    try:
        return await run_agent(
            api_key=key,
            message=body.message.strip(),
            thread_id=thread_id,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502,
            detail=f"Ошибка агента: {format_llm_error(exc)}",
        ) from exc


@app.post("/api/chat/stream")
async def chat_stream(
    body: ChatRequest,
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
) -> StreamingResponse:
    key = _require_api_key(x_gemini_api_key)
    thread_id = (body.thread_id or "").strip() or str(uuid.uuid4())
    message = body.message.strip()

    async def event_gen() -> AsyncIterator[str]:
        async for payload in stream_agent(
            api_key=key,
            message=message,
            thread_id=thread_id,
        ):
            yield _sse(payload)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


app.mount("/", StaticFiles(directory=str(FRONTEND), html=True), name="frontend")
