"""UI-действия агента в рамках одного запроса."""

from __future__ import annotations

from contextvars import ContextVar, Token
from typing import Any

_ui_actions: ContextVar[list[dict[str, Any]] | None] = ContextVar("ui_actions", default=None)


def begin_ui_capture() -> Token:
    return _ui_actions.set([])


def end_ui_capture(token: Token) -> None:
    _ui_actions.reset(token)


def record_ui_action(action: dict[str, Any]) -> None:
    bucket = _ui_actions.get()
    if bucket is None:
        bucket = []
        _ui_actions.set(bucket)
    bucket.append(action)


def get_ui_actions() -> list[dict[str, Any]]:
    return list(_ui_actions.get() or [])
