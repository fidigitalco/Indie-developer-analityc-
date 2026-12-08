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

## Before exposing it publicly

This MVP has **no authentication**: anyone who can open the URL can see and change the workspace. That is fine for a
demo with sample data. Do not connect real accounts until sign-in is added, or put the site behind the platform's
basic-auth / access protection.
