# Start the app with Docker

Docker Compose starts the website, Python API, and PostgreSQL database together. You do not need to install or configure PostgreSQL separately.

## Before you start

1. Install Docker Desktop and open it. Wait until Docker Desktop says it is running.
2. A Groq API key is optional for starting the website. You need one to process messages, voice notes, and images.

If you have a Groq key, copy the example settings file in this folder:

```cmd
copy .env.example .env
```

Open `.env`, put your key after `GROQ_API_KEY=`, and save the file. Keep `.env` private. Do not share it or commit it to source control. If you do not have a key, skip these steps; the website and demo sign-ins can still start.

## Start the app

Open Command Prompt and run these commands:

```cmd
cd /d "F:\Agentic Agent\docker"
docker compose up --build
```

The first run downloads the required images and builds the app, so it may take a few minutes. When it is ready, open the website:

```cmd
start http://localhost:3000
```

Other useful pages:

- Website: <http://localhost:3000>
- API status: <http://localhost:8000/health>
- Interactive API guide: <http://localhost:8000/docs>

Keep the Command Prompt window open while using the app. Press `Ctrl+C` there to stop the services.

## Demo sign-ins

The password for all demo accounts is `Demo@1234`.

| Email | Access |
| --- | --- |
| `admin@etihad.demo` | Dashboard and all teams |
| `sales@etihad.demo` | Sales |
| `finance@etihad.demo` | Finance |
| `recovery@etihad.demo` | Recovery |
| `cs@etihad.demo` | Customer Service |
| `marketing@etihad.demo` | Marketing & Leads |
| `transfer@etihad.demo` | File Transfer & Possession |

These are sample accounts for local testing only.

## Useful Docker commands

Run these from the `docker` folder. If you opened a new Command Prompt, first run:

```cmd
cd /d "F:\Agentic Agent\docker"
```

Start the app again without rebuilding:

```cmd
docker compose up
```

Rebuild after changing code:

```cmd
docker compose up --build
```

See whether services are running:

```cmd
docker compose ps
```

Show live logs:

```cmd
docker compose logs -f
```

Stop the services:

```cmd
docker compose down
```

Delete the local database and uploaded files as well as stopping the services:

```cmd
docker compose down -v
```

**Warning:** `docker compose down -v` permanently deletes the app's local database and uploaded files. The database tables and sample lookup data are created again the next time you start the app.

## Where the local data goes

Docker keeps the PostgreSQL database and uploaded files in named volumes. Stopping the services does not normally erase that data. The example plots, owners, and payment details are made up. This setup is for local testing only.

## Fix common problems

- **Docker command not found:** Install Docker Desktop, open it, wait for it to start, and then open a new Command Prompt.
- **Website does not open:** Wait for the first build to finish. Check `docker compose ps` and `docker compose logs -f`.
- **Database is not ready:** Check `docker compose logs db`. Once the database is healthy, start the app again with `docker compose up`.
- **Message or media processing fails:** Check that `GROQ_API_KEY` is set correctly in `docker\.env`, then recreate the backend:

  ```cmd
  docker compose up --force-recreate backend
  ```

- **A port is already in use:** Another app may be using port 3000 or 8000. Close that app or change the port mapping in `compose.yaml`.
- **Demo sign-in does not work:** Use the exact demo password above. If you have changed the local database, resetting with `docker compose down -v` restores its sample data but erases all local records.

## Files in this folder

- `compose.yaml` starts the three services.
- `backend.Dockerfile` builds the Python API image.
- `frontend.Dockerfile` builds the Next.js website image.
- `init.sql` creates the database tables and sample lookup records.
- `startup.md` is this setup guide.
