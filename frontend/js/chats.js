const CHATS_STORAGE_KEY = "pravo.agentChats.v1";

const WELCOME_TEXT =
  "Доброе утро. Готов помочь с портфелем договоров: сроки, P0/P1/P2 и условия по контрагентам. Задайте вопрос или выберите подсказку ниже.";

let chatStore = { activeId: null, chats: [] };

function _newId() {
  try {
    if (crypto.randomUUID) return crypto.randomUUID();
  } catch (_) {}
  return "chat-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function _formatChatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const yesterday =
    d.getFullYear() === y.getFullYear() &&
    d.getMonth() === y.getMonth() &&
    d.getDate() === y.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return hh + ":" + mm;
  if (yesterday) return "вчера";
  return (
    String(d.getDate()).padStart(2, "0") +
    "." +
    String(d.getMonth() + 1).padStart(2, "0")
  );
}

function _previewFromText(text) {
  const t = String(text || "")
    .replace(/\s+/g, " ")
    .replace(/[*_#`>]+/g, "")
    .trim();
  if (!t) return "Пустой чат";
  return t.length > 72 ? t.slice(0, 71) + "…" : t;
}

function _titleFromText(text) {
  const t = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return "Новый чат";
  return t.length > 36 ? t.slice(0, 35) + "…" : t;
}

function loadChatStore() {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.chats) && parsed.chats.length) {
        chatStore = {
          activeId: parsed.activeId || parsed.chats[0].id,
          chats: parsed.chats,
        };
        if (!chatStore.chats.some((c) => c.id === chatStore.activeId)) {
          chatStore.activeId = chatStore.chats[0].id;
        }
        return chatStore;
      }
    }
  } catch (_) {}

  const id = _newId();
  chatStore = {
    activeId: id,
    chats: [
      {
        id,
        title: "Новый чат",
        preview: _previewFromText(WELCOME_TEXT),
        updatedAt: Date.now(),
        messages: [{ role: "bot", text: WELCOME_TEXT, at: Date.now() }],
      },
    ],
  };
  persistChatStore();
  return chatStore;
}

function persistChatStore() {
  try {
    localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chatStore));
  } catch (_) {}
}

function getActiveChat() {
  return (
    chatStore.chats.find((c) => c.id === chatStore.activeId) ||
    chatStore.chats[0] ||
    null
  );
}

function getActiveThreadId() {
  const chat = getActiveChat();
  return chat ? chat.id : _newId();
}

function createChat(opts) {
  const id = _newId();
  const welcome = !!(opts && opts.withWelcome);
  const chat = {
    id,
    title: "Новый чат",
    preview: welcome ? _previewFromText(WELCOME_TEXT) : "Пустой чат",
    updatedAt: Date.now(),
    messages: welcome
      ? [{ role: "bot", text: WELCOME_TEXT, at: Date.now() }]
      : [],
  };
  chatStore.chats.unshift(chat);
  chatStore.activeId = id;
  persistChatStore();
  return chat;
}

let pendingDeleteChatIndex = null;

function closeConfirmDeleteChat() {
  pendingDeleteChatIndex = null;
  const overlay = document.getElementById("confirmOverlay");
  if (!overlay) return;
  overlay.classList.remove("show");
  if (!document.getElementById("settingsOverlay")?.classList.contains("show")) {
    document.body.classList.remove("modal-open");
  }
}

function openConfirmDeleteChat(i) {
  const chat = chatStore.chats[i];
  if (!chat) return;
  pendingDeleteChatIndex = i;
  const overlay = document.getElementById("confirmOverlay");
  const title = document.getElementById("confirmTitle");
  const lead = document.getElementById("confirmLead");
  const okBtn = document.getElementById("confirmOkBtn");
  const onlyChat = chatStore.chats.length <= 1;
  const name = chat.title || "Новый чат";
  if (title) {
    title.textContent = onlyChat ? "Очистить чат?" : "Удалить чат?";
  }
  if (lead) {
    lead.innerHTML = onlyChat
      ? "История «<b></b>» будет очищена. Это действие нельзя отменить."
      : "Чат «<b></b>» будет удалён без возможности восстановления.";
    const bold = lead.querySelector("b");
    if (bold) bold.textContent = name;
  }
  if (okBtn) {
    const label = onlyChat ? "Очистить" : "Удалить";
    okBtn.innerHTML =
      '<span class="material-symbols-outlined">delete</span>' + label;
    if (typeof hydrateIcons === "function") hydrateIcons(okBtn);
  }
  if (overlay) {
    overlay.classList.add("show");
    document.body.classList.add("modal-open");
  }
  setTimeout(() => {
    document.getElementById("confirmCancelBtn")?.focus();
  }, 40);
}

function performDeleteAgentChat(i) {
  const chat = chatStore.chats[i];
  if (!chat) return;
  if (chatStore.chats.length <= 1) {
    chatStore.chats = [];
    createChat({ withWelcome: true });
    renderAgentChats();
    renderChatMessages();
    if (typeof renderSuggestChips === "function") renderSuggestChips();
    if (typeof toast === "function") toast("Чат очищен", "delete");
    return;
  }
  const wasActive = chat.id === chatStore.activeId;
  chatStore.chats.splice(i, 1);
  if (wasActive) {
    chatStore.activeId = chatStore.chats[0].id;
  }
  persistChatStore();
  renderAgentChats();
  renderChatMessages();
  if (typeof renderSuggestChips === "function") renderSuggestChips();
  if (typeof toast === "function") toast("Чат удалён", "delete");
}

function deleteAgentChat(i, evt) {
  if (evt) {
    evt.preventDefault();
    evt.stopPropagation();
  }
  if (typeof chatBusy !== "undefined" && chatBusy) {
    if (typeof toast === "function") {
      toast("Дождитесь ответа агента", "warning");
    }
    return;
  }
  if (!chatStore.chats[i]) return;
  openConfirmDeleteChat(i);
}

function initConfirmDeleteChat() {
  const overlay = document.getElementById("confirmOverlay");
  if (!overlay || overlay.dataset.bound === "1") return;
  overlay.dataset.bound = "1";
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeConfirmDeleteChat();
  });
  document.getElementById("confirmCancelBtn")?.addEventListener("click", closeConfirmDeleteChat);
  document.getElementById("confirmOkBtn")?.addEventListener("click", () => {
    const i = pendingDeleteChatIndex;
    closeConfirmDeleteChat();
    if (typeof i === "number" && i >= 0) performDeleteAgentChat(i);
  });
}

function appendChatMessage(role, text) {
  const chat = getActiveChat();
  if (!chat) return;
  const body = String(text || "").trim();
  if (!body) return;
  chat.messages.push({ role, text: body, at: Date.now() });
  chat.updatedAt = Date.now();
  chat.preview = _previewFromText(body);
  if (role === "user" && (!chat.title || chat.title === "Новый чат")) {
    chat.title = _titleFromText(body);
  }
  const idx = chatStore.chats.findIndex((c) => c.id === chat.id);
  if (idx > 0) {
    chatStore.chats.splice(idx, 1);
    chatStore.chats.unshift(chat);
  }
  persistChatStore();
  if (typeof renderAgentChats === "function") renderAgentChats();
  if (typeof updateChatHeader === "function") updateChatHeader();
  if (typeof renderSuggestChips === "function") renderSuggestChips();
}

function renderChatMessages() {
  const host = document.getElementById("chat");
  const chat = getActiveChat();
  if (!host || !chat) return;

  if (!chat.messages.length) {
    host.innerHTML =
      '<div class="msg bot"><div><div class="who">Агент</div><div class="bubble md">' +
      (typeof formatBubbleHtml === "function"
        ? formatBubbleHtml(WELCOME_TEXT, "bot")
        : escapeHtml(WELCOME_TEXT)) +
      "</div></div></div>";
    return;
  }

  host.innerHTML = chat.messages
    .map((m) => {
      if (m.role === "user") {
        return (
          '<div class="msg user"><div><div class="who" style="text-align:right">Вы</div><div class="bubble">' +
          (typeof formatBubbleHtml === "function"
            ? formatBubbleHtml(m.text, "user")
            : escapeHtml(m.text).replace(/\n/g, "<br>")) +
          "</div></div></div>"
        );
      }
      const when = m.at ? " · " + _formatChatTime(m.at) : "";
      return (
        '<div class="msg bot"><div><div class="who">Агент' +
        when +
        '</div><div class="bubble md">' +
        (typeof formatBubbleHtml === "function"
          ? formatBubbleHtml(m.text, "bot")
          : escapeHtml(m.text).replace(/\n/g, "<br>")) +
        "</div></div></div>"
      );
    })
    .join("");
  if (typeof scrollChat === "function") scrollChat();
  if (typeof updateChatHeader === "function") updateChatHeader();
}

function agentChatHTML(a, i) {
  const active = a.id === chatStore.activeId;
  const cls = "side-item agent-chat " + (active ? "active" : "dim");
  const name = escapeHtml(a.title || "Новый чат");
  const preview = escapeHtml(a.preview || "");
  const time = escapeHtml(_formatChatTime(a.updatedAt));
  return (
    '<div class="' +
    cls +
    '" role="button" tabindex="0" aria-pressed="' +
    active +
    '" onclick="selectAgentChat(' +
    i +
    ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();selectAgentChat(' +
    i +
    ')}">' +
    '<span class="top">' +
    '<span class="name">' +
    name +
    "</span>" +
    '<span class="chat-item-actions">' +
    '<span class="aux">' +
    time +
    "</span>" +
    '<button type="button" class="chat-del-btn" title="Удалить чат" aria-label="Удалить чат" onclick="deleteAgentChat(' +
    i +
    ', event)">' +
    '<span class="material-symbols-outlined" data-svg-icon="delete">delete</span>' +
    "</button>" +
    "</span></span>" +
    '<span class="preview">' +
    preview +
    "</span></div>"
  );
}

function renderAgentChats() {
  const el = document.getElementById("agentChats");
  if (!el) return;
  const list = chatStore.chats.map(agentChatHTML).join("");
  el.innerHTML =
    '<div class="side-section agent-chats">' +
    '<div class="side-section-head">' +
    "<span>Чаты с агентом</span>" +
    '<button type="button" class="chat-new-btn" onclick="newAgentChat()" title="Новый чат" aria-label="Новый чат">' +
    '<span class="material-symbols-outlined" data-svg-icon="add_circle">add_circle</span>' +
    "</button></div>" +
    '<div class="side-list agent-list">' +
    list +
    "</div></div>";
  if (typeof hydrateIcons === "function") hydrateIcons(el);
}

function selectAgentChat(i) {
  const chat = chatStore.chats[i];
  if (!chat || chat.id === chatStore.activeId) return;
  if (typeof chatBusy !== "undefined" && chatBusy) {
    if (typeof toast === "function") {
      toast("Дождитесь ответа агента или отмените запрос", "warning");
    }
    return;
  }
  chatStore.activeId = chat.id;
  persistChatStore();
  renderAgentChats();
  renderChatMessages();
  if (typeof renderSuggestChips === "function") renderSuggestChips();
}

function newAgentChat() {
  if (typeof chatBusy !== "undefined" && chatBusy) {
    if (typeof toast === "function") {
      toast("Дождитесь ответа агента", "warning");
    }
    return;
  }
  createChat({ withWelcome: true });
  renderAgentChats();
  renderChatMessages();
  if (typeof renderSuggestChips === "function") renderSuggestChips();
  const input = document.getElementById("chatInput");
  if (input) input.focus();
}

function initAgentChats() {
  loadChatStore();
  initConfirmDeleteChat();
  renderAgentChats();
  renderChatMessages();
  if (typeof updateChatHeader === "function") updateChatHeader();
  if (typeof renderSuggestChips === "function") renderSuggestChips();

  const root = document.querySelector(
    ".inputbar > .material-symbols-outlined[data-svg-icon='add_circle'], .inputbar > .material-symbols-outlined"
  );
  if (root) {
    root.title = "Новый чат";
    root.style.cursor = "pointer";
    root.addEventListener("click", newAgentChat);
  }
}
