# Etihad Town One Inbox, frontend

    npm install
    npm run dev        # http://localhost:3000

Configure `NEXT_PUBLIC_API_URL` in `.env.local` (for example,
`http://localhost:8000/api`) before starting the frontend. Requests are sent to
the configured API; this frontend does not provide mock responses or local demo
authentication.

The API client uses these routes relative to `NEXT_PUBLIC_API_URL`:

- `POST /auth/login`, `GET /auth/me`, `GET /samples`, and `POST /inbox`
- `POST /chat/reset` and `GET /chat/{conversation_id}`
- `GET /drafts`, `GET /drafts/{id}`, and `PATCH /drafts/{id}`
- `POST /drafts/{id}/approve`, `POST /drafts/{id}/reject`, and `GET /stats`
