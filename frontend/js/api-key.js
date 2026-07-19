const GEMINI_KEY_STORAGE = "pravo.geminiApiKey";

function getGeminiApiKey() {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || "").trim();
  } catch (_) {
    return "";
  }
}

function setGeminiApiKey(value) {
  const key = String(value || "").trim();
  try {
    if (key) localStorage.setItem(GEMINI_KEY_STORAGE, key);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch (_) {}
  return key;
}

function clearGeminiApiKey() {
  setGeminiApiKey("");
}

function geminiAuthHeaders(extra) {
  const headers = Object.assign({ Accept: "application/json" }, extra || {});
  const key = getGeminiApiKey();
  if (key) headers["X-Gemini-API-Key"] = key;
  return headers;
}

async function verifyGeminiApiKey(key) {
  const candidate = String(key || "").trim();
  if (!candidate) {
    return { ok: false, detail: "Введите API key" };
  }
  const res = await fetch("/api/health/llm", {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Gemini-API-Key": candidate,
    },
  });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {}
  if (!res.ok) {
    const detail =
      (data && (data.detail || data.message)) ||
      "Ключ не принят или Gemini недоступен";
    return {
      ok: false,
      detail: String(detail) + " ← " + location.origin,
    };
  }
  return { ok: true, detail: "Ключ работает", data };
}

function updateKeyStatusPill() {
  const pill = document.getElementById("keyStatusPill");
  if (!pill) return;
  const hasKey = !!getGeminiApiKey();
  pill.classList.toggle("ok", hasKey);
  pill.classList.toggle("warn", !hasKey);
  const label = pill.querySelector(".tx");
  if (label) {
    label.textContent = hasKey ? "Gemini key сохранён" : "Нет Gemini API key";
  }
  pill.title = hasKey
    ? "Ключ лежит в localStorage этого браузера"
    : "Откройте Настройки и вставьте ключ из Google AI Studio";
}
