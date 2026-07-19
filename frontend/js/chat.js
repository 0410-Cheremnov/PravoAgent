let chatBusy = false;
let chatAbort = null;

function getThreadId() {
  if (typeof getActiveThreadId === "function") return getActiveThreadId();
  try {
    return (crypto.randomUUID && crypto.randomUUID()) || "local-" + Date.now();
  } catch (_) {
    return "local-" + Date.now();
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inlineMarkdown(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  s = s.replace(/_([^_\n]+)_/g, "<em>$1</em>");
  return s;
}

function renderMarkdown(text) {
  const raw = String(text || "").replace(/\r\n/g, "\n").trimEnd();
  if (!raw.trim()) return "";

  const lines = raw.split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      out.push('<h4 class="md-h">' + inlineMarkdown(h3[1]) + "</h4>");
      i += 1;
      continue;
    }
    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      out.push('<h3 class="md-h">' + inlineMarkdown(h2[1]) + "</h3>");
      i += 1;
      continue;
    }
    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      out.push('<h3 class="md-h">' + inlineMarkdown(h1[1]) + "</h3>");
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(
          "<li>" +
            inlineMarkdown(lines[i].trim().replace(/^[-*•]\s+/, "")) +
            "</li>"
        );
        i += 1;
      }
      out.push('<ul class="md-list">' + items.join("") + "</ul>");
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(
          "<li>" +
            inlineMarkdown(lines[i].trim().replace(/^\d+[.)]\s+/, "")) +
            "</li>"
        );
        i += 1;
      }
      out.push('<ol class="md-list">' + items.join("") + "</ol>");
      continue;
    }

    const para = [];
    while (i < lines.length) {
      const t = lines[i].trim();
      if (
        !t ||
        /^#{1,3}\s+/.test(t) ||
        /^[-*•]\s+/.test(t) ||
        /^\d+[.)]\s+/.test(t)
      ) {
        break;
      }
      para.push(t);
      i += 1;
    }
    out.push(
      '<p class="md-p">' + para.map((l) => inlineMarkdown(l)).join("<br>") + "</p>"
    );
  }

  return out.join("");
}

function formatBubbleHtml(text, role) {
  if (role === "bot") return renderMarkdown(text);
  return escapeHtml(text).replace(/\n/g, "<br>");
}

function scrollChat() {
  const c = document.getElementById("chat");
  if (c && c.parentElement) c.parentElement.scrollTop = c.parentElement.scrollHeight;
}

function updateChatHeader() {
  const titleEl = document.getElementById("chatHeadTitle");
  const metaEl = document.getElementById("chatHeadMeta");
  const chat =
    typeof getActiveChat === "function" ? getActiveChat() : null;
  if (titleEl) {
    titleEl.textContent = (chat && chat.title) || "Новый чат";
  }
  if (metaEl) {
    const n = chat && Array.isArray(chat.messages) ? chat.messages.length : 0;
    metaEl.textContent = n ? n + " сообщ." : "";
  }
}

function setAgentStatus(text) {
  const box = document.getElementById("agentStatus");
  const label = document.getElementById("agentStatusText");
  if (!box) return;
  const msg = String(text || "").trim();
  if (!msg) {
    box.classList.remove("show");
    return;
  }
  if (label) label.textContent = msg;
  box.classList.add("show");
  if (typeof hydrateIcons === "function") hydrateIcons(box);
}

function shortPartyName(party) {
  return String(party || "")
    .replace(/^ООО\s+/i, "")
    .replace(/^АО\s+/i, "")
    .replace(/[«»"]/g, "")
    .trim();
}

function findDocByPartyHint(text) {
  const hay = String(text || "").toLowerCase();
  if (!hay || !Array.isArray(docs)) return null;
  for (const d of docs) {
    const full = String(d.c || d.party || "").toLowerCase();
    const short = shortPartyName(d.c || d.party).toLowerCase();
    const id = String(d.id || "").toLowerCase();
    if (
      (short && hay.includes(short)) ||
      (full && hay.includes(full)) ||
      (id && hay.includes(id))
    ) {
      return d;
    }
  }
  return null;
}

function resolveSuggestContextDoc() {
  if (
    typeof selectedDocIdx === "number" &&
    selectedDocIdx >= 0 &&
    Array.isArray(docs) &&
    docs[selectedDocIdx]
  ) {
    return docs[selectedDocIdx];
  }

  if (
    typeof idx === "number" &&
    Array.isArray(actions) &&
    actions[idx] &&
    Array.isArray(docs)
  ) {
    const a = actions[idx];
    const byParty = findDocByPartyHint(a.party || "");
    if (byParty) return byParty;
    if (a.doc_id) {
      const byId = docs.find((d) => d.id === a.doc_id);
      if (byId) return byId;
    }
  }

  const chat = typeof getActiveChat === "function" ? getActiveChat() : null;
  if (chat) {
    const parts = [chat.title, chat.preview];
    if (Array.isArray(chat.messages)) {
      for (let i = chat.messages.length - 1; i >= 0 && parts.length < 6; i--) {
        parts.push(chat.messages[i].text);
      }
    }
    const hit = findDocByPartyHint(parts.join("\n"));
    if (hit) return hit;
  }

  return null;
}

function buildSuggestChips() {
  const chips = [];
  const seen = new Set();
  const push = (label, prompt) => {
    const key = prompt.trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    chips.push({ label, prompt: key });
  };

  let mode = "actions";
  try {
    const on = document.querySelector(".mt.on");
    if (on && on.dataset.mode) mode = on.dataset.mode;
    if (document.getElementById("paneDoc")?.style.display !== "none") {
      mode = "doc";
    }
  } catch (_) {}

  const ctxDoc = resolveSuggestContextDoc();
  if (ctxDoc) {
    const fullParty = ctxDoc.c || ctxDoc.party;
    const party = shortPartyName(fullParty);
    if (party) {
      push("Что по " + party + "?", "Что по " + fullParty + "?");
      push("Сроки " + party, "Какие сроки по договору с " + fullParty + "?");
      push(
        "Риски " + party,
        "Какие риски и срочные действия по " + fullParty + "?"
      );
    }
  }

  if (mode === "calendar") {
    push("Сроки на этой неделе", "Какие сроки на этой неделе?");
    push("Ближайшие дедлайны", "Какие ближайшие дедлайны в портфеле?");
  } else if (
    mode === "actions" &&
    typeof idx === "number" &&
    Array.isArray(actions) &&
    actions[idx]
  ) {
    const a = actions[idx];
    push(
      "Про " + String(a.lev || "P").toUpperCase(),
      "Расскажи про действие " +
        String(a.lev || "").toUpperCase() +
        ": " +
        (a.title || "") +
        (a.party ? " (" + a.party + ")" : "")
    );
  }

  push("Покажи все P0", "Покажи все P0");
  push("Сроки на этой неделе", "Какие сроки на этой неделе?");

  if (!ctxDoc && Array.isArray(docs) && docs.length) {
    const other =
      docs.find((d) => /вектор/i.test(d.c || d.party || "")) || docs[0];
    const party = shortPartyName(other.c || other.party);
    if (party) {
      push("Что по " + party + "?", "Что по " + (other.c || other.party) + "?");
    }
  }

  return chips.slice(0, 4);
}

function renderSuggestChips() {
  const host = document.getElementById("suggestChips");
  if (!host) return;
  const chips = buildSuggestChips();
  host.innerHTML = chips
    .map(
      (c, i) =>
        '<button type="button" class="sg" data-sg="' +
        i +
        '">' +
        escapeHtml(c.label) +
        "</button>"
    )
    .join("");
  host.querySelectorAll(".sg").forEach((el) => {
    el.addEventListener("click", () => {
      const i = Number(el.getAttribute("data-sg"));
      const chip = chips[i];
      if (chip) askLive(chip.prompt);
    });
  });
}

function appendUser(t) {
  const c = document.getElementById("chat");
  c.insertAdjacentHTML(
    "beforeend",
    '<div class="msg user"><div><div class="who" style="text-align:right">Вы</div><div class="bubble">' +
      formatBubbleHtml(t, "user") +
      "</div></div></div>"
  );
  scrollChat();
}

function beginBotStream() {
  const c = document.getElementById("chat");
  const id = "bot-" + Date.now();
  c.insertAdjacentHTML(
    "beforeend",
    '<div class="msg bot" id="' +
      id +
      '"><div><div class="who">Агент</div><div class="bubble md streaming"></div></div></div>'
  );
  scrollChat();
  return {
    id,
    bubble: document.querySelector("#" + id + " .bubble"),
    text: "",
  };
}

function applyUiAction(action) {
  if (!action || !action.pane) return;
  if (action.pane === "calendar") {
    setMode("calendar");
    return;
  }
  if (action.pane === "actions") {
    setMode("actions");
    if (typeof action.card_index === "number" && action.card_index >= 0) {
      gotoCard(action.card_index);
    }
    return;
  }
  if (action.pane === "doc") {
    if (typeof action.doc_index === "number" && action.doc_index >= 0) {
      selectDoc(action.doc_index);
      return;
    }
    if (action.doc_id && Array.isArray(docs)) {
      const idxDoc = docs.findIndex((d) => d.id === action.doc_id);
      if (idxDoc >= 0) {
        selectDoc(idxDoc);
        return;
      }
    }
    setMode("doc");
  }
}

function setComposerBusy(busy) {
  chatBusy = busy;
  const input = document.getElementById("chatInput");
  const btn = document.getElementById("sendBtn");
  const bar = document.getElementById("chatInputBar");
  if (input) input.disabled = busy;
  if (bar) bar.classList.toggle("busy", busy);
  if (btn) btn.disabled = busy || !(input && input.value.trim());
  document.querySelectorAll(".suggest .sg").forEach((el) => {
    el.style.pointerEvents = busy ? "none" : "";
    el.style.opacity = busy ? "0.55" : "";
  });
  if (!busy) setAgentStatus("");
}

function stopChat() {
  if (chatAbort) {
    chatAbort.abort();
  }
}

async function askLive(message) {
  const text = String(message || "").trim();
  if (!text || chatBusy) return;

  if (typeof getGeminiApiKey === "function" && !getGeminiApiKey()) {
    if (typeof toast === "function") {
      toast("Сначала вставьте Gemini API key в настройках", "warning");
    }
    if (typeof openSettings === "function") openSettings();
    return;
  }

  appendUser(text);
  if (typeof appendChatMessage === "function") appendChatMessage("user", text);
  updateChatHeader();
  setComposerBusy(true);
  setAgentStatus("Думаю…");
  const stream = beginBotStream();
  chatAbort = new AbortController();

  try {
    const res = await fetch("/api/chat/stream", {
      method: "POST",
      headers:
        typeof geminiAuthHeaders === "function"
          ? geminiAuthHeaders({ "Content-Type": "application/json" })
          : { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, thread_id: getThreadId() }),
      signal: chatAbort.signal,
    });

    if (!res.ok) {
      let detail = "Ошибка " + res.status;
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch (_) {}
      if (res.status === 401 && typeof openSettings === "function") openSettings();
      throw new Error(detail);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const part of parts) {
        const lines = part.split("\n");
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (!raw) continue;
          let payload;
          try {
            payload = JSON.parse(raw);
          } catch (_) {
            continue;
          }
          if (payload.type === "status") {
            setAgentStatus(payload.text || "");
          } else if (payload.type === "token" && payload.text) {
            setAgentStatus("");
            stream.text += payload.text;
            stream.bubble.innerHTML = formatBubbleHtml(stream.text, "bot");
            scrollChat();
          } else if (payload.type === "ui" && payload.action) {
            applyUiAction(payload.action);
            if (typeof renderSuggestChips === "function") renderSuggestChips();
          } else if (payload.type === "error") {
            throw new Error(payload.detail || "Ошибка агента");
          }
        }
      }
    }

    if (!stream.text.trim()) {
      stream.bubble.innerHTML = formatBubbleHtml("Пустой ответ агента.", "bot");
      stream.text = "Пустой ответ агента.";
    }
    stream.bubble.classList.remove("streaming");
    if (typeof appendChatMessage === "function") {
      appendChatMessage("bot", stream.text);
    }
    updateChatHeader();
  } catch (err) {
    let botText = "";
    if (err && err.name === "AbortError") {
      botText = stream.text || "Запрос отменён.";
      stream.bubble.innerHTML = formatBubbleHtml(botText, "bot");
    } else {
      const msg = (err && err.message) || String(err);
      botText = "Не удалось получить ответ: " + msg;
      stream.bubble.innerHTML = formatBubbleHtml(botText, "bot");
      if (typeof toast === "function") toast(msg, "error");
    }
    stream.bubble.classList.remove("streaming");
    if (typeof appendChatMessage === "function" && botText) {
      appendChatMessage("bot", botText);
    }
    updateChatHeader();
  } finally {
    chatAbort = null;
    setComposerBusy(false);
    updateSendState();
  }
}

function sendChat() {
  const i = document.getElementById("chatInput");
  if (!i || !i.value.trim() || chatBusy) return;
  const text = i.value.trim();
  i.value = "";
  updateSendState();
  askLive(text);
}
