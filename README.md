# PravoAgent

Демо рабочего пространства юриста с live-агентом (LangGraph + Gemini).

## Ссылки

- **Демо:** _URL появится после публикации на Render_
- **Репозиторий:** https://github.com/0410-Cheremnov/PravoAgent

## Стек

- Frontend: статический UI
- Backend: FastAPI
- Агент: LangGraph + Google Gemini (API key вводит пользователь в браузере, на сервер не сохраняется)

## Быстрый старт

```bash
python -m venv .venv
# Windows:  .venv\Scripts\activate
# macOS/Linux:  source .venv/bin/activate

pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Откройте http://localhost:8000  
Health: http://localhost:8000/api/health

Через Docker:

```bash
docker build -t pravo-agent .
docker run -p 8000:8000 pravo-agent
```

В репозитории также есть `Dockerfile` и `render.yaml` для деплоя одним сервисом (например, на Render). На free-tier возможен холодный старт ~30–60 с.

## Как пользоваться

1. Откройте настройки (кнопка статуса Gemini в topbar или `/#settings`) и вставьте API key из [Google AI Studio](https://aistudio.google.com/apikey).
2. Ключ хранится только в `localStorage` и отправляется заголовком `X-Gemini-API-Key`.
3. Задайте вопрос в чате, например:
   - «Какие сроки на этой неделе?»
   - «Покажи все P0»
   - «Что по ООО ТехноПром?»

Агент отвечает по демо-договорам и может переключать панели UI (календарь, карточки действий, документ).

## Демо-данные

Документы: `backend/data/documents/` (markdown + YAML frontmatter).  
В frontmatter лежат сроки, обязательства, карточки действий (`action`) и события (`events`) — UI и агент читают один источник.  
Снимок портфеля: `GET /api/portfolio`. «Сегодня» в календаре — текущая дата.

## API агента

| Метод | Путь | Описание |
|--------|------|----------|
| POST | `/api/chat/stream` | SSE-стрим ответа |
| POST | `/api/chat` | Ответ целиком |
| GET | `/api/health/llm` | Проверка ключа Gemini |

```bash
curl -N -X POST http://127.0.0.1:8000/api/chat/stream \
  -H "Content-Type: application/json" \
  -H "X-Gemini-API-Key: YOUR_KEY" \
  -d '{"message":"Какие сроки на этой неделе?","thread_id":"demo-1"}'
```

## Proxy (локально)

Если системный прокси задан как `socks4://…` (часто Clash), `backend/agent/proxy.py` нормализует схему и для Gemini отключает чтение прокси из окружения. Нужен пакет `httpx[socks]` / `socksio`.
