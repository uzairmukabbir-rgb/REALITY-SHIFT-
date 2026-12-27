# REALITY SHIFT — Free backend setup

The free backend uses the Supabase project configured in `public/index.html`.

## Services
- Supabase Auth handles account creation, login, and sessions.
- Supabase Postgres stores player profiles, room membership, and ban state.
- Supabase Realtime Broadcast carries live room movement and combat events.
- The `game-control` Edge Function handles room creation/joining and Owner Panel moderation.

No Render server or Termux process is required.

## Database
The migrations `free_realtime_game_backend` and `fix_realtime_rls_policies` create the profile, room, and room-member tables and apply row-level security.

## Owner account
1. Register the intended owner account in the game and complete email confirmation if Supabase requests it.
2. In Supabase SQL Editor, promote only that account:
   ```sql
   UPDATE public.profiles
   SET role = 'owner'
   WHERE id = (
     SELECT id FROM auth.users
     WHERE lower(email) = lower('uzair.mukabir@gmail.com')
   );
   ```
3. Log out and log in again so the game reloads the role.

Never share database passwords, service-role keys, or private credentials.

## Build
GitHub Actions → Build REALITY SHIFT APK, AAB and EXE → Run workflow.
The Android build uses the bundled game UI and the configured Supabase backend; it does not need a Render URL.

## Free-tier limits
Supabase free usage has quotas and inactivity limits. If the project pauses or reaches its quota, online login and multiplayer may temporarily stop until it is restored or usage resets.
