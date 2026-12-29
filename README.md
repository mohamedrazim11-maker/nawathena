# Nawathena

Nawathena is a Sri Lankan accommodation discovery and property-listing platform. The application runs as one Next.js project: the existing React UI is hosted by the Next.js App Router, and the API is implemented by Next.js route handlers using Supabase (`@supabase/supabase-js` for data, `@supabase/ssr` for cookie-backed authentication) and Supabase Auth.

## Requirements

- Node.js 20.9 or newer
- A Supabase project with PostgreSQL and the PostGIS extension enabled
- Cloudinary credentials for property image uploads
- A valid Supabase secret key (server-only) only if you want to run `npm run admin:setup` or create users from the admin UI

## Run locally

1. Copy `.env.example` to `.env` (or use `.env.local`). Set:
   - `NEXT_PUBLIC_SUPABASE_URL` to your Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the publishable/anon key from **Project Settings → API**.
   - `SUPABASE_SERVICE_ROLE_KEY` only for administrative provisioning scripts/admin flows. It is server-only and must never be exposed to the browser or prefixed with `NEXT_PUBLIC_`.
   - Cloudinary credentials.
2. Apply the Supabase schema and RLS policies. For a new project, run [`database/schema.sql`](./database/schema.sql) in the Supabase SQL Editor. For an existing project, run [`database/migrations/20261230_supabase_auth_profiles.sql`](./database/migrations/20261230_supabase_auth_profiles.sql). These create/align the existing `profiles`, `properties`, `property_images`, `subscriptions`, `inquiries`, `property_reports`, `favourites`, `landmarks`, and `contact_interactions` tables; they do not create duplicate user tables. The migration enables Row Level Security and adds policies so owners can manage only their own rows and administrators can manage the platform.
3. Install and start the Next.js application:

   ```powershell
   npm install
   npm run dev
   ```

   Open `http://localhost:3000`.

4. Create the first administrator with `npm run admin:setup` (interactive, server-side Supabase Admin API), or create the user in the Supabase Dashboard and set `profiles.role = 'admin'`. Sign in at `/adminNawathen/login` with that email and password.

The old local PostgreSQL/PG driver fallback was removed. The application no longer connects with `pg` and no longer uses local PostgreSQL credentials or a separate JWT/bcrypt authentication layer.

## Production

Run `npm run build`, then `npm start`. Configure all environment variables in the deployment environment (server-only secrets must remain server-only). Apply the schema/migration to the Supabase project before starting the application. Supabase Auth cookies must work behind your proxy; avoid caching authenticated responses.

## Environment variables

See `.env.example`. Required for normal operation:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Server-only:

- `SUPABASE_SERVICE_ROLE_KEY` — used only by `scripts/admin-bootstrap.mjs` and administrative provisioning; never ship it to client code.

Cloudinary:

- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `MAX_IMAGE_SIZE_MB`, `MAX_IMAGES_PER_PROPERTY`

Public contact/social links:

- `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_SUPPORT_PHONE`, `NEXT_PUBLIC_FACEBOOK_URL`, `NEXT_PUBLIC_YOUTUBE_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`

Do not commit `.env`, `.env.local`, or production secrets. The service-role key is never sent to browser code.

## Application structure

- `app/` — Next.js App Router UI shell and same-origin `/api/v1/*` route handler with the per-request Supabase server client.
- `src/` — the UI, pages, components, contexts, translations, and client services.
- `src/server/` — Supabase API, authentication, and property operations.
- `src/lib/supabase/` — browser and server Supabase clients plus the shared profile mapper.
- `database/schema.sql` — fresh-install schema with UUIDs, PostGIS locations, triggers, and RLS policies.
- `database/migrations/` — idempotent migrations for existing Supabase projects.

Owners can enable phone-call requests, WhatsApp contact requests, or both for each listing. Visitors submit those requests through Nawathena's inquiry system; owner phone numbers are not included in public property responses or direct contact links. Owners review requests from the inquiries dashboard.

All existing client routes and screens continue to be served by the client router inside the Next.js app shell. API calls use the same origin and no separate backend process or CORS configuration is required.