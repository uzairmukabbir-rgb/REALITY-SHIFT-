# REALITY SHIFT — free cloud setup
1. Create a free Supabase project and run `supabase/schema.sql` in SQL Editor.
2. Copy the Postgres connection URI from Supabase Database settings. Keep it private.
3. Connect this repository to Render and deploy the included `render.yaml` blueprint.
4. In Render environment settings, set `DATABASE_URL` to the Supabase connection URI. Render generates `JWT_SECRET`.
5. Check `https://YOUR-SERVICE.onrender.com/api/health`; it must show `ok: true` and `database: connected`.
6. GitHub → Actions → Build REALITY SHIFT APK, AAB and EXE → Run workflow. Enter the Render HTTPS URL.
7. Download the APK and AAB artifacts from that completed run.
Free services can sleep or pause when inactive. Owner role is assigned to the configured owner email at registration; this project does not yet verify email ownership, so do not publish owner credentials.

## Promote the owner account safely
Register and log in once using the owner's email address. Then run this SQL in Supabase SQL Editor, replacing the email with the exact owner email:

```sql
UPDATE public.users SET role='owner' WHERE lower(email)=lower('uzair.mukabir@gmail.com');
```

Do not give anyone the database connection string or JWT secret. The game server checks owner permissions from the database.
