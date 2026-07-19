"""Демо-документы и снимок портфеля для UI."""

from __future__ import annotations

import re
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

DOCUMENTS_DIR = Path(__file__).resolve().parent / "data" / "documents"


def as_of_date() -> date:
    return date.today()


def as_of() -> str:
    return as_of_date().isoformat()


MONTH_RU = {
    1: "янв",
    2: "фев",
    3: "мар",
    4: "апр",
    5: "май",
    6: "июн",
    7: "июл",
    8: "авг",
    9: "сен",
    10: "окт",
    11: "ноя",
    12: "дек",
}

_LEV_UI: dict[str, tuple[str, str]] = {
    "p0": ("urgent", "Срочно"),
    "p1": ("warn", "Скоро срок"),
    "p2": ("calm", "В работе"),
}


def _split_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    if not text.startswith("---"):
        return {}, text
    match = re.match(r"^---\s*\n(.*?)\n---\s*\n(.*)$", text, re.DOTALL)
    if not match:
        return {}, text
    meta = yaml.safe_load(match.group(1)) or {}
    if not isinstance(meta, dict):
        meta = {}
    return meta, match.group(2).strip()


def _normalize_deadlines(deadlines: list[Any]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for item in deadlines:
        if not isinstance(item, dict):
            continue
        row = dict(item)
        raw_date = row.get("date")
        if hasattr(raw_date, "isoformat"):
            row["date"] = raw_date.isoformat()
        elif raw_date is not None:
            row["date"] = str(raw_date)
        normalized.append(row)
    return normalized


def load_documents() -> list[dict[str, Any]]:
    docs: list[dict[str, Any]] = []
    if not DOCUMENTS_DIR.exists():
        return docs
    for path in sorted(DOCUMENTS_DIR.glob("*.md")):
        meta, body = _split_frontmatter(path.read_text(encoding="utf-8"))
        deadlines = meta.get("deadlines") or []
        obligations = meta.get("obligations") or []
        if not isinstance(deadlines, list):
            deadlines = []
        if not isinstance(obligations, list):
            obligations = []
        deadlines = _normalize_deadlines(deadlines)
        action = meta.get("action")
        if action is not None and not isinstance(action, dict):
            action = None
        events = meta.get("events") or []
        if not isinstance(events, list):
            events = []
        docs.append(
            {
                "id": str(meta.get("id") or path.stem),
                "filename": path.name,
                "title": meta.get("title") or path.stem,
                "party": meta.get("party") or "",
                "status": meta.get("status") or "ok",
                "risk": meta.get("risk"),
                "comments": int(meta.get("comments") or 0),
                "pct": meta.get("pct"),
                "card_index": meta.get("card_index", -1),
                "deadlines": deadlines,
                "obligations": obligations,
                "action": action,
                "events": [e for e in events if isinstance(e, dict)],
                "text": body,
            }
        )

    def sort_key(doc: dict[str, Any]) -> tuple[int, str]:
        idx = doc.get("card_index", -1)
        try:
            idx_int = int(idx)
        except (TypeError, ValueError):
            idx_int = -1
        # Known action cards first (0,1,2...), then observational docs.
        order = idx_int if idx_int >= 0 else 10_000
        return order, str(doc.get("title") or "")

    docs.sort(key=sort_key)
    return docs


def _actions_from_docs(documents: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows: list[tuple[int, dict[str, Any]]] = []
    for doc in documents:
        action = doc.get("action")
        if not isinstance(action, dict):
            continue
        try:
            card = int(doc.get("card_index", -1))
        except (TypeError, ValueError):
            card = -1
        if card < 0:
            continue
        lev = str(action.get("lev") or doc.get("risk") or "p2").lower()
        tag, tagtx = _LEV_UI.get(lev, ("calm", "В работе"))
        if action.get("tag"):
            tag = str(action["tag"])
        if action.get("tagtx"):
            tagtx = str(action["tagtx"])
        prov = action.get("prov") or []
        if not isinstance(prov, list):
            prov = [str(prov)]
        rows.append(
            (
                card,
                {
                    "lev": lev,
                    "tag": tag,
                    "tagtx": tagtx,
                    "party": action.get("party") or doc["party"],
                    "conf": int(action.get("conf") or 0),
                    "title": action.get("title") or doc["title"],
                    "ev": action.get("ev") or "",
                    "ba": action.get("ba") or "",
                    "ur": action.get("ur") or "",
                    "prov": [str(p) for p in prov],
                    "prim": action.get("prim") or "Отправить",
                    "sec": action.get("sec") or "Открыть черновик",
                    "doc_id": doc["id"],
                },
            )
        )
    rows.sort(key=lambda item: item[0])
    return [row for _, row in rows]


def _events_from_docs(documents: list[dict[str, Any]]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for doc in documents:
        try:
            default_card = int(doc.get("card_index", -1))
        except (TypeError, ValueError):
            default_card = -1
        for event in doc.get("events") or []:
            if not isinstance(event, dict):
                continue
            try:
                card = int(event.get("card", default_card))
            except (TypeError, ValueError):
                card = default_card
            items.append(
                {
                    "cls": event.get("cls") or "n",
                    "name": event.get("name") or doc["party"],
                    "what": event.get("what") or "",
                    "when": event.get("when") or "",
                    "link": event.get("link") or "",
                    "card": card,
                }
            )
    return items


def _upcoming_from_docs(documents: list[dict[str, Any]]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for doc in documents:
        for deadline in doc.get("deadlines") or []:
            if not isinstance(deadline, dict):
                continue
            raw_date = deadline.get("date")
            if hasattr(raw_date, "isoformat"):
                date_str = raw_date.isoformat()
            else:
                date_str = str(raw_date or "")
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_str):
                continue
            _year, month, day = date_str.split("-")
            items.append(
                {
                    "date": date_str,
                    "dd": day,
                    "mm": MONTH_RU[int(month)],
                    "t": deadline.get("label") or doc["title"],
                    "s": deadline.get("clause") or doc["party"],
                    "lev": deadline.get("level") or doc.get("risk") or "p2",
                    "card": int(deadline.get("card", doc.get("card_index", -1))),
                    "doc_id": doc["id"],
                }
            )
    items.sort(key=lambda x: x["date"])
    return items


def _calendar_marks(upcoming: list[dict[str, Any]], year: int, month: int) -> dict[str, str]:
    marks: dict[str, str] = {}
    for item in upcoming:
        y, m, d = item["date"].split("-")
        if int(y) != year or int(m) != month:
            continue
        day = str(int(d))
        lev = item.get("lev") or "p2"
        prev = marks.get(day)
        if prev is None or lev < prev:
            marks[day] = lev
    return marks


def _ui_documents(documents: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ui_docs: list[dict[str, Any]] = []
    for doc in documents:
        row: dict[str, Any] = {
            "id": doc["id"],
            "n": doc["title"],
            "c": doc["party"],
            "st": doc["status"],
            "cmt": doc["comments"],
        }
        if doc.get("risk"):
            row["risk"] = doc["risk"]
        if doc.get("pct") is not None:
            row["pct"] = doc["pct"]
        ui_docs.append(row)
    return ui_docs


def _doc_details(documents: list[dict[str, Any]]) -> dict[str, Any]:
    details: dict[str, Any] = {}
    for doc in documents:
        oblig = []
        for item in doc.get("obligations") or []:
            if not isinstance(item, dict):
                continue
            oblig.append(
                {
                    "ic": item.get("icon") or "description",
                    "t": item.get("title") or "",
                    "s": item.get("summary") or "",
                    "tag": item.get("tag") or "norm",
                    "tx": item.get("tag_text") or "",
                }
            )
        details[doc["id"]] = {
            "name": doc["title"],
            "party": doc["party"],
            "oblig": oblig,
            "comments": [],
        }
    if "dogovor-44-25-tehnoprom" in details:
        details["dogovor-44-25-tehnoprom"]["comments"] = [
            {
                "w": "Вы · 3 дня назад",
                "t": (
                    "Следи за п. 7.4 и финансовым состоянием поставщика — "
                    "это ключевой риск по этому контрагенту."
                ),
            }
        ]
    return details


def get_portfolio() -> dict[str, Any]:
    return _get_portfolio_cached(as_of())


@lru_cache(maxsize=8)
def _get_portfolio_cached(as_of_day: str) -> dict[str, Any]:
    today = date.fromisoformat(as_of_day)
    documents = load_documents()
    upcoming = _upcoming_from_docs(documents)
    return {
        "as_of": as_of_day,
        "documents": [
            {
                "id": d["id"],
                "filename": d["filename"],
                "title": d["title"],
                "party": d["party"],
                "status": d["status"],
                "risk": d.get("risk"),
                "deadlines": d.get("deadlines") or [],
                "text": d["text"],
            }
            for d in documents
        ],
        "ui": {
            "docs": _ui_documents(documents),
            "actions": _actions_from_docs(documents),
            "events": _events_from_docs(documents),
            "upcoming": upcoming,
            "doc_details": _doc_details(documents),
            "calendar": {
                "year": today.year,
                "month": today.month,
                "today": today.day,
                "marks": _calendar_marks(upcoming, today.year, today.month),
            },
        },
    }

