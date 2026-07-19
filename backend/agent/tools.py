"""Инструменты агента по демо-документам портфеля."""

from __future__ import annotations

import json
import re
from typing import Any, Literal

from langchain_core.tools import tool

from backend.agent.state import record_ui_action
from backend.portfolio import as_of, get_portfolio


def _documents() -> list[dict[str, Any]]:
    return list(get_portfolio().get("documents") or [])


def _actions() -> list[dict[str, Any]]:
    return list((get_portfolio().get("ui") or {}).get("actions") or [])


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.casefold()).strip()


def _find_doc(query: str) -> dict[str, Any] | None:
    q = _norm(query)
    if not q:
        return None
    docs = _documents()
    for doc in docs:
        if _norm(doc["id"]) == q or _norm(doc.get("filename") or "") == q:
            return doc
    for doc in docs:
        hay = " ".join(
            [
                str(doc.get("id") or ""),
                str(doc.get("title") or ""),
                str(doc.get("party") or ""),
                str(doc.get("filename") or ""),
            ]
        )
        if q in _norm(hay):
            return doc
    return None


@tool
def list_documents() -> str:
    """Список договоров в портфеле: id, название, сторона, статус, риски."""
    rows = []
    for doc in _documents():
        rows.append(
            {
                "id": doc["id"],
                "title": doc["title"],
                "party": doc["party"],
                "status": doc.get("status"),
                "risk": doc.get("risk"),
                "deadlines": [d.get("date") for d in (doc.get("deadlines") or [])],
            }
        )
    return json.dumps({"as_of": as_of(), "documents": rows}, ensure_ascii=False, indent=2)


@tool
def read_document(doc_query: str) -> str:
    """Прочитать полный текст договора по id, номеру или названию контрагента.

    Args:
        doc_query: например dogovor-44-25-tehnoprom, «ТехноПром», №44/25
    """
    doc = _find_doc(doc_query)
    if not doc:
        known = ", ".join(d["id"] for d in _documents())
        return f"Документ не найден по запросу «{doc_query}». Известные id: {known}"
    payload = {
        "id": doc["id"],
        "title": doc["title"],
        "party": doc["party"],
        "deadlines": doc.get("deadlines") or [],
        "text": doc.get("text") or "",
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


@tool
def find_deadlines(party_or_doc: str = "") -> str:
    """Найти сроки и дедлайны в портфеле. Можно сузить по контрагенту или договору.

    Args:
        party_or_doc: опциональный фильтр (ТехноПром, Вектор, №12/25…). Пусто — все сроки.
    """
    q = _norm(party_or_doc)
    items = []
    for doc in _documents():
        if q:
            hay = _norm(f"{doc['id']} {doc['title']} {doc['party']}")
            if q not in hay:
                continue
        for deadline in doc.get("deadlines") or []:
            items.append(
                {
                    "date": deadline.get("date"),
                    "label": deadline.get("label"),
                    "clause": deadline.get("clause"),
                    "level": deadline.get("level"),
                    "card": deadline.get("card"),
                    "doc_id": doc["id"],
                    "party": doc["party"],
                    "title": doc["title"],
                }
            )
    items.sort(key=lambda x: str(x.get("date") or ""))
    return json.dumps({"as_of": as_of(), "deadlines": items}, ensure_ascii=False, indent=2)


@tool
def search_corpus(query: str) -> str:
    """Простой поиск по тексту всех договоров (пункты, пени, гарантия и т.п.).

    Args:
        query: ключевые слова для поиска
    """
    q = _norm(query)
    if not q:
        return "Пустой запрос"
    hits = []
    for doc in _documents():
        text = doc.get("text") or ""
        lines = text.splitlines()
        matched = []
        for i, line in enumerate(lines):
            if q in _norm(line):
                start = max(0, i - 1)
                end = min(len(lines), i + 2)
                matched.append("\n".join(lines[start:end]).strip())
        if matched or q in _norm(f"{doc['title']} {doc['party']}"):
            hits.append(
                {
                    "doc_id": doc["id"],
                    "title": doc["title"],
                    "party": doc["party"],
                    "snippets": matched[:5] or [doc["title"]],
                }
            )
    return json.dumps({"query": query, "hits": hits}, ensure_ascii=False, indent=2)


@tool
def list_priority_actions() -> str:
    """Очередь приоритетных действий P0/P1/P2 и их основания."""
    return json.dumps({"actions": _actions()}, ensure_ascii=False, indent=2)


@tool
def ui_navigate(
    pane: Literal["calendar", "actions", "doc"],
    card_index: int = -1,
    doc_id: str = "",
) -> str:
    """Открыть панель интерфейса у пользователя: календарь, очередь действий или карточку документа.

    Вызывай, когда уместно показать срок в календаре, карточку P0/P1/P2 или конкретный договор.

    Args:
        pane: calendar | actions | doc
        card_index: индекс карточки действия (0=P0 ТехноПром, 1=P1 СнабКонтур, 2=P2 Вектор), или -1
        doc_id: id документа для pane=doc (например dogovor-44-25-tehnoprom)
    """
    action: dict[str, Any] = {"pane": pane}
    if card_index >= 0:
        action["card_index"] = card_index
    if doc_id:
        doc = _find_doc(doc_id)
        resolved_id = doc["id"] if doc else doc_id
        action["doc_id"] = resolved_id
        ui_docs = (get_portfolio().get("ui") or {}).get("docs") or []
        for i, row in enumerate(ui_docs):
            if row.get("id") == resolved_id:
                action["doc_index"] = i
                break
    record_ui_action(action)
    return json.dumps({"ok": True, "ui": action}, ensure_ascii=False)


TOOLS = [
    list_documents,
    read_document,
    find_deadlines,
    search_corpus,
    list_priority_actions,
    ui_navigate,
]
