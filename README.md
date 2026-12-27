# REALITY SHIFT

A browser-based 3D multiplayer game prototype built with Node.js, Express, Socket.IO and Three.js.

## First build features
- Account registration and login.
- Password hashing using bcryptjs.
- Signed login tokens and server-side role checks.
- Owner panel with player listing and ban/unban controls.
- Single-player exploration and online rooms.
- Future, Lost and Magic world themes.
- Keyboard and mobile touch movement.

## Run locally
Requires Node.js 18 or newer.

Install dependencies:
```bash
npm install
```

Set private environment variables before starting. Never commit these values:
- `JWT_SECRET`: a long random signing secret.
- `OWNER_EMAIL`: the owner email.
- `OWNER_SETUP_KEY`: a private setup key required to register the initial owner account.

Termux / Linux example:
```bash
export JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
export OWNER_EMAIL="uzair.mukabir@gmail.com"
export OWNER_SETUP_KEY="put-a-long-private-one-time-key-here"
npm start
```

Open `http://127.0.0.1:3000`. Register the owner account using the configured owner email and private setup key. Choose a new strong password. Other players register normally.

## Important
This is an early playable foundation, not a finished photorealistic game. The current 3D scene uses procedural placeholder geometry. Character animation, production-quality models, verified email, persistent production database, HTTPS deployment and load testing are still required before a public launch. User records are currently stored in a local JSON file under `data/users.json`. Online rooms run only while this server is running. Three.js is loaded from a CDN, so the browser needs internet access.
