function showSettingsStatus(kind, text) {
  const box = document.getElementById("settingsStatus");
  if (!box) return;
  box.className = "settings-status show " + kind;
  box.textContent = text;
}

function openSettings() {
  const overlay = document.getElementById("settingsOverlay");
  const input = document.getElementById("apiKeyInput");
  if (!overlay) return;
  closePalette && closePalette();
  if (input) {
    input.value = getGeminiApiKey();
    input.type = "password";
    const toggleIcon = document.querySelector("#toggleKeyBtn .material-symbols-outlined");
    if (toggleIcon) {
      toggleIcon.removeAttribute("data-svg-icon");
      toggleIcon.innerHTML = "";
      toggleIcon.textContent = "visibility";
      if (typeof hydrateIcons === "function") hydrateIcons(toggleIcon);
    }
  }
  if (getGeminiApiKey()) {
    showSettingsStatus("info", "Ключ уже сохранён в этом браузере. Можно проверить или заменить.");
  } else {
    showSettingsStatus("info", "Вставьте ключ из Google AI Studio и нажмите «Сохранить».");
  }
  overlay.classList.add("show");
  document.body.classList.add("modal-open");
  try {
    history.replaceState(null, "", "#settings");
  } catch (_) {}
  setTimeout(() => input && input.focus(), 80);
}

function closeSettings() {
  const overlay = document.getElementById("settingsOverlay");
  if (!overlay || !overlay.classList.contains("show")) return;
  overlay.classList.remove("show");
  document.body.classList.remove("modal-open");
  updateKeyStatusPill();
  if (location.hash === "#settings") {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (_) {}
  }
}

function initSettingsModal() {
  const overlay = document.getElementById("settingsOverlay");
  const input = document.getElementById("apiKeyInput");
  const toggleBtn = document.getElementById("toggleKeyBtn");
  if (!overlay || !input) return;

  document.querySelectorAll("[data-open-settings]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      openSettings();
    });
  });

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeSettings();
  });

  document.getElementById("settingsCloseBtn")?.addEventListener("click", closeSettings);

  toggleBtn?.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    const icon = toggleBtn.querySelector(".material-symbols-outlined");
    if (icon) {
      icon.removeAttribute("data-svg-icon");
      icon.innerHTML = "";
      icon.textContent = show ? "visibility_off" : "visibility";
      if (typeof hydrateIcons === "function") hydrateIcons(icon);
    }
  });

  document.getElementById("settingsSaveBtn")?.addEventListener("click", () => {
    const key = setGeminiApiKey(input.value);
    input.value = key;
    updateKeyStatusPill();
    showSettingsStatus(key ? "ok" : "err", key ? "Ключ сохранён локально." : "Ключ очищен.");
  });

  document.getElementById("settingsClearBtn")?.addEventListener("click", () => {
    clearGeminiApiKey();
    input.value = "";
    updateKeyStatusPill();
    showSettingsStatus("info", "Ключ удалён из localStorage.");
  });

  document.getElementById("settingsCheckBtn")?.addEventListener("click", async () => {
    const btn = document.getElementById("settingsCheckBtn");
    const key = input.value.trim() || getGeminiApiKey();
    showSettingsStatus("info", "Проверяю ключ в Gemini…");
    if (btn) btn.disabled = true;
    try {
      const result = await verifyGeminiApiKey(key);
      if (result.ok) {
        setGeminiApiKey(key);
        input.value = key;
        updateKeyStatusPill();
        const model = result.data && result.data.model ? " · " + result.data.model : "";
        showSettingsStatus("ok", "Ключ принят" + model);
      } else {
        showSettingsStatus("err", result.detail);
      }
    } catch (err) {
      showSettingsStatus("err", "Сеть/сервер недоступны: " + err);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  if (location.hash === "#settings") openSettings();
}
