"""Патч прокси (socks4 → socks5) для вызовов Gemini через httpx."""

from __future__ import annotations

import os
from typing import Any
from urllib.parse import urlparse, urlunparse
from urllib.request import getproxies as _stdlib_getproxies

_PROXY_ENV_KEYS = (
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
)
_UNSUPPORTED = frozenset({"socks", "socks4"})
_PATCHED = False


def _normalize_proxy_url(url: str) -> str | None:
    raw = (url or "").strip()
    if not raw:
        return None
    if "://" not in raw:
        raw = f"http://{raw}"
    parsed = urlparse(raw)
    if not parsed.scheme or not parsed.netloc:
        return None
    scheme = parsed.scheme.lower()
    if scheme in _UNSUPPORTED:
        scheme = "socks5"
    elif scheme not in ("http", "https", "socks5", "socks5h"):
        return None
    return urlunparse(parsed._replace(scheme=scheme))


def _clear_proxy_env() -> None:
    for key in _PROXY_ENV_KEYS:
        os.environ.pop(key, None)
    os.environ["NO_PROXY"] = "*"
    os.environ["no_proxy"] = "*"


def prepare_llm_http() -> None:
    """Patch httpx and clear socks4 from env. Idempotent."""
    global _PATCHED
    if _PATCHED:
        return

    import httpx
    import httpx._utils as httpx_utils
    import urllib.request

    original_proxy_init = httpx.Proxy.__init__

    def patched_proxy_init(self: Any, url: Any, **kwargs: Any) -> None:
        if isinstance(url, str):
            fixed = _normalize_proxy_url(url)
            if fixed:
                url = fixed
        else:
            scheme = (getattr(url, "scheme", "") or "").lower()
            if scheme in _UNSUPPORTED:
                try:
                    url = url.copy_with(scheme="socks5")
                except (AttributeError, TypeError, ValueError):
                    pass
        return original_proxy_init(self, url, **kwargs)

    httpx.Proxy.__init__ = patched_proxy_init  # type: ignore[method-assign]

    def safe_getproxies() -> dict[str, str]:
        out: dict[str, str] = {}
        for key, value in _stdlib_getproxies().items():
            if key == "no":
                out[key] = value
                continue
            fixed = _normalize_proxy_url(value)
            if fixed:
                out[key] = fixed
        return out

    urllib.request.getproxies = safe_getproxies  # type: ignore[assignment]
    httpx_utils.get_environment_proxies = lambda: {}  # type: ignore[assignment]
    _clear_proxy_env()
    _PATCHED = True


def llm_client_proxy_kwargs() -> dict[str, dict[str, Any]]:
    prepare_llm_http()
    return {"client_args": {"trust_env": False}}
