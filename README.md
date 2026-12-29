# Nawathena

Nawathena is a Sri Lankan accommodation discovery and property-listing platform. The application runs as one Next.js project: the existing React UI is hosted by the Next.js App Router, and the API is implemented by Next.js route handlers using Supabase-hosted PostgreSQL/PostGIS via the `pg` driver.

## Requirements

- Node.js 20.9 or newer
- A Supabase project with PostgreSQL and the PostGIS extension enabled (or local PostgreSQL/PostGIS for development)
- Cloudinary credentials for property image uploads

## Run locally

1. Copy `.env.example` to `.env`. Set `SUPABASE_DB_URL` to the PostgreSQL connection URI from **Supabase Dashboard → Project Settings → Database → Connection string**. Choose a connection method supported by your hosting environment, keep SSL enabled (`sslmode=require`), and URL-encode special characters in the password. Also set a strong `SECRET_KEY` and Cloudinary credentials.
2. In the Supabase SQL Editor, run [`database/schema.sql`](./database/schema.sql) to create the application tables, indexes, triggers, and PostGIS location fields.
   For an existing installation, apply [`database/migrations/20261229_owner_contact_requests.sql`](./database/migrations/20261229_owner_contact_requests.sql) instead of rerunning the full schema.
3. If developing against a local database instead, leave `SUPABASE_DB_URL` and `DATABASE_URL` blank and start PostgreSQL/PostGIS with `docker compose up -d postgres`.
4. Install and start the Next.js application:

   ```powershell
   npm install
   npm run dev
   ```

Open `http://localhost:3000`.

## Production

Run `npm run build`, then `npm start`. Configure `SUPABASE_DB_URL` (or `DATABASE_URL`) and all other environment variables in the deployment environment. The database connection URI must be server-only and use SSL. Apply [`database/schema.sql`](./database/schema.sql) to the Supabase project before starting the application. In production, both the database URI and `SECRET_KEY` are required.

## Environment variables

See `.env.example` for Supabase PostgreSQL, local database fallback, authentication, administrator sign-in, Cloudinary upload, and public contact/social-link settings. The application connects directly to Supabase PostgreSQL using `pg`; no Supabase service-role key or browser database credentials are needed. Run `npm run admin:setup` in an interactive terminal to create the first administrator and securely configure the separate administrator login in `.env.local`; restart Next.js afterward. Do not commit `.env` or `.env.local` or production secrets.

## Application structure

- `app/` — Next.js App Router UI shell and same-origin `/api/v1/*` route handler.
- `src/` — the existing UI, pages, components, contexts, translations, and client services.
- `src/server/` — Next.js API implementation, PostgreSQL connection, authentication, and property operations.
- `public/` — existing static assets.
- `database/schema.sql` — SQL setup for Supabase PostgreSQL and PostGIS.

Owners can enable phone-call requests, WhatsApp contact requests, or both for each listing. Visitors submit those requests through Nawathena's inquiry system; owner phone numbers are not included in public property responses or direct contact links. Owners review requests from the inquiries dashboard.

All existing client routes and screens continue to be served by the client router inside the Next.js app shell. API calls use the same origin and no separate FastAPI process or CORS configuration is required.
