# Deploying DevPulse

The repository root contains a `Dockerfile` that builds the React app and serves it from the FastAPI backend, so the
whole product runs as **one container on port 8000** (web app at `/`, API at `/api`, health check at `/api/health`).

## Any Docker host

```bash
docker compose up -d --build
```

Open `http://<server>:8000`. Data (SQLite) is stored in the `devpulse-data` volume and survives restarts and redeploys.

## Coolify / Dokploy

1. Create a new application from the GitHub repository `fidigitalco/Indie-developer-analityc-`
   and select the branch you want to deploy.
2. Build pack: **Dockerfile** (path `Dockerfile`, context `/`). Alternatively choose **Docker Compose** and use
   `docker-compose.yml`.
3. Port: **8000**. Give it its own domain or subdomain (for example `devpulse.example.com`), never the domain of
   another site on the same server; the platform's proxy adds HTTPS.
4. Add a persistent volume mounted at **`/data`** (Compose already declares one).
5. Health check path: `/api/health`. Deploy.

## Environment variables

| Variable | Default in image | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:////data/devpulse.db` | Use `postgresql+psycopg://user:pass@host:5432/db` for PostgreSQL (add the driver to `requirements.txt`). |
| `SEED_DEMO_DATA` | `true` | Fills a new workspace with clearly labelled demo data. Set `false` for an empty workspace. |
| `STATIC_DIR` | `/app/static` | Folder with the built frontend. Leave empty to run the API only. |
| `CORS_ORIGINS` | empty | Only needed if the frontend is hosted on a different origin. |
| `DEVPULSE_SECRET_KEY` | empty | Fernet key for stored credentials. Set it (and back it up); otherwise a key is generated in `SECRET_KEY_FILE`. |
| `SECRET_KEY_FILE` | `/data/secret.key` | Used only when `DEVPULSE_SECRET_KEY` is empty. Lives on the data volume. |
| `SCHEDULER_ENABLED` | `true` | Daily sync, exchange rates, alerts and digest inside the container. Keep a single replica/worker. |
| `SYNC_INTERVAL_HOURS` | `24` | How often each live integration is synced. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS`, `SMTP_SSL` | empty | Optional e-mail delivery. |
| `INSIGHTS_PROVIDER`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | `rules` | Set `anthropic` and a key for AI insights (paid API). |

The full list with comments is in `backend/.env.example`.

## Before exposing it publicly

DevPulse requires sign-in: every `/api` route except health, register and login needs a session, and each
account only sees its own workspace. Stored credentials are encrypted and never sent back to the browser.
Before connecting real accounts:

1. Set `DEVPULSE_SECRET_KEY` (a Fernet key) so credentials survive container rebuilds.
2. Set `COOKIE_SECURE=true` (the site is served over HTTPS) and `DOCS_ENABLED=false`.
3. Open the site, create your account, then set `ALLOW_REGISTRATION=false` and redeploy so nobody
   else can sign up.

Basic auth on the proxy is optional extra protection; it is no longer the only barrier.
