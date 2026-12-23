# Etihad Town One Inbox

Etihad Town One Inbox is a sample web app for collecting customer messages and helping staff turn them into work records. A message might be about a plot booking, a payment, an overdue installment, a complaint, a new buyer, or a file transfer.

The app can read text, voice notes, and images of receipts. It sorts the information into one or more team queues and prepares a draft. Staff can check and correct the draft. A record only becomes approved after a staff member approves it.

This project is a local demo, not a production service. Its sample people, plots, and payments are made-up data. Do not use it for real customer or payment records.

## How it works

1. A staff member enters or pastes a message into the app's inbox. They can type it or attach an audio or image file. This is a demo inbox, not a live WhatsApp or email connection.
2. The backend prepares the message for processing. For audio and images, it asks Groq to transcribe or read the content. The app also uses Groq to understand messages and prepare structured drafts.
3. The assistant can look up sample plot, owner, dealer, and installment information in PostgreSQL. One message can create drafts for more than one team.
4. Staff sign in and review drafts in their team's queue. A draft may need clarification before it is ready.
5. A staff member can edit, approve, or reject a draft. Approval creates the approved record and an audit entry.

Messages, drafts, review actions, and approved records are stored in PostgreSQL. Uploaded media is kept in a local Docker volume. The app does not connect to real WhatsApp or email accounts and does not send replies to customers. Message content sent for AI processing is sent to Groq, so use only test data.

## Teams

- Sales
- Finance
- Recovery
- Customer Service
- Marketing & Leads
- File Transfer & Possession

Each team account can review its own team's drafts. The administrator account can view the dashboard and all teams.

## Technology

- **Website:** Next.js, React, TypeScript, and Tailwind CSS.
- **Backend API:** Python, FastAPI, and Uvicorn.
- **Database:** PostgreSQL. SQLAlchemy connects the Python service to the database.
- **Message processing:** LangGraph organizes the processing steps. Groq provides AI models for understanding text, transcribing audio, and reading images.
- **Local services:** Docker Compose runs the website, API, and database together.

## Start the app with Docker

This is the simplest way to run the full project. Install and start Docker Desktop first. From Command Prompt, run:

```cmd
cd /d "F:\Agentic Agent\docker"
docker compose up --build
```

When the services have started, open <http://localhost:3000>. The API status is at <http://localhost:8000/health>, and its interactive API guide is at <http://localhost:8000/docs>.

The website and demo sign-ins can start without a Groq key, but processing new messages, voice notes, and images needs one. To enable this, copy `docker\.env.example` to `docker\.env`, then add your key after `GROQ_API_KEY=`:

```text
GROQ_API_KEY=your_groq_api_key
```

Keep the key private. More Docker commands and setup help are in [docker/startup.md](./docker/startup.md).

## Demo sign-ins

All demo accounts use the password `Demo@1234`.

| Email | Access |
| --- | --- |
| `admin@etihad.demo` | Dashboard and all teams |
| `sales@etihad.demo` | Sales |
| `finance@etihad.demo` | Finance |
| `recovery@etihad.demo` | Recovery |
| `cs@etihad.demo` | Customer Service |
| `marketing@etihad.demo` | Marketing & Leads |
| `transfer@etihad.demo` | File Transfer & Possession |

These accounts are for local testing only. Do not use the demo password for a deployed or shared service.

## Run the website and API without Docker

You need Python, Node.js, and a running PostgreSQL server. Create a database named `etihad_inbox`, then run the database setup script from the project folder:

```cmd
psql -d etihad_inbox -f docker\init.sql
```

Set `DATABASE_URL` and `JWT_SECRET` in a `.env` file in the project folder. Set `GROQ_API_KEY` there too if you want AI message processing. For a local PostgreSQL account, the database URL looks like this:

```text
DATABASE_URL=postgresql+psycopg2://postgres:YOUR_PASSWORD@localhost:5432/etihad_inbox
JWT_SECRET=replace-this-with-a-private-random-value
GROQ_API_KEY=your_groq_api_key
```

Install and start the backend from the project folder:

```cmd
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn api:app --reload --host 0.0.0.0 --port 8000
```

In another Command Prompt window, install and start the website:

```cmd
cd /d "F:\Agentic Agent\frontend"
npm ci
set NEXT_PUBLIC_API_URL=http://localhost:8000/api
npm run dev
```

Then open <http://localhost:3000>.

## Project files

- `api.py` defines the FastAPI service, including sign-in, inbox, draft review, and dashboard routes.
- `agent_graph.py` processes messages, prepares drafts, and calls Groq and database lookup tools.
- `core_db.py` connects to PostgreSQL and stores users, messages, drafts, approvals, and audit events.
- `run_local.py` provides a terminal-based chat, media processing, and evaluation menu.
- `docker/compose.yaml` describes the local database, backend, and frontend services.
- `docker/init.sql` creates the database tables and inserts fake example lookup records.
- `frontend/` contains the Next.js website.

## Important limits

- This app is for local development and demonstration, not production use.
- It has no live WhatsApp or email connection.
- Groq processes message content sent to the AI service. Do not submit private or real customer information.
- Docker's default database password and JWT secret are only suitable for local testing.
- Stopping Docker keeps database and uploaded data in Docker volumes. Removing volumes deletes that local data.
