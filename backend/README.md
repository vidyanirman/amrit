# EDITNEX AI backend

This folder contains the private server-side API for the EDITNEX AI text chatbot. It is separate from the existing static website files.

## Render settings

- Runtime: Node
- Root Directory: `backend`
- Build Command: `npm install`
- Start Command: `npm start`

## Environment variables

Set these in the Render service dashboard. Never commit API keys to GitHub.

- `GROQ_API_KEY`: Groq API key, entered privately by the authorized account administrator.
- `FRONTEND_ORIGIN`: `https://editnex.site` (add another exact origin separated by a comma only if the site uses it).
- `GROQ_MODEL`: optional; defaults to `llama-3.3-70b-versatile`.

Render supplies `PORT` automatically.

## Endpoints

- `GET /health`: service health check.
- `POST /api/chat`: accepts JSON `{ "message": "..." }` and returns JSON `{ "reply": "..." }`.

The API key is read only on the server. The browser must call this backend and must never contain the Groq key.
