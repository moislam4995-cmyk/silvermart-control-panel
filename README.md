# Silvermart Control Panel

A responsive, BloxCord-inspired staff management dashboard for the Silvermart Roblox group.

## Current build

This first commit provides a frontend preview:
- Responsive dark dashboard
- Navigation for overview, members, training sessions, shifts, activity, ranking, moderation, logbook, reports, integrations and settings
- Silvermart Roblox experience reference cards
- Clear preview labels where live data is not connected

## Roblox group

Group ID: `701042857`

## Separate Roblox experiences

| Experience | Place ID |
|---|---:|
| Main Store | 129013654859046 |
| Application Centre | 81195466735417 |
| Training Centre | 125153926270809 |

The Main Store, Application Centre and Training Centre remain separate Roblox experiences. This website is an additional management tool.

## Run locally

Open `index.html` in a browser, or serve this folder using a static file server.

## Important: preview only

The current build does not yet include live Roblox OAuth, live group data, persistent records, ranking actions, Discord webhook delivery, Trello sync or Roblox game-server event ingestion. These require a secure backend, database, server-side secrets and Roblox server integration.

Never put Roblox client secrets, Discord webhook URLs, Trello tokens or other credentials in frontend JavaScript or in a public repository.

## Planned implementation stages

1. Secure backend and Roblox OAuth login.
2. Group membership and rank-based permissions for group `701042857`.
3. Training session scheduling, staff assignments, attendance and pass/fail records.
4. Main Store shift management and activity ingestion.
5. Ranking review workflow and audit log.
6. Discord webhook relay and Trello integration.
7. Deployment and production security review.


## Roblox sign-in backend (Cloudflare Worker)

The repository now includes a Cloudflare Worker that implements Roblox OAuth 2.0 Authorization Code + PKCE, validates the signed OAuth state, retrieves the Roblox profile, checks Silvermart group membership, and issues a signed, HTTP-only session cookie. Only group members at rank 3 (Trainee) or above are currently admitted.

### Required Roblox OAuth setup

1. Register an OAuth application in the Roblox Creator Dashboard: https://create.roblox.com/dashboard/credentials
2. Enable the `openid` and `profile` scopes.
3. After choosing your final HTTPS Worker domain, add this exact redirect URI to the Roblox OAuth app: `https://YOUR-WORKER-DOMAIN/auth/callback`.
4. Keep the Roblox client secret private.

### Deploy with Cloudflare Workers

1. Install Wrangler locally: `npm install --save-dev wrangler`.
2. Log in: `npx wrangler login`.
3. Set the Worker secrets (do not commit them):
   - `npx wrangler secret put ROBLOX_CLIENT_ID`
   - `npx wrangler secret put ROBLOX_CLIENT_SECRET`
   - `npx wrangler secret put ROBLOX_REDIRECT_URI`
   - `npx wrangler secret put SESSION_SECRET`
4. Use a long random value (at least 32 characters) for `SESSION_SECRET`.
5. Deploy: `npx wrangler deploy`.
6. Set `ROBLOX_REDIRECT_URI` to the exact deployed Worker callback URL and ensure it exactly matches the redirect URI registered in Roblox.

The first deployment creates a `workers.dev` address if your Cloudflare account has that option enabled. Use that exact address for the registered callback URI and Worker secret.

### Authentication endpoints

- `GET /auth/login` starts Roblox sign-in.
- `GET /auth/callback` validates the OAuth response and creates a signed session.
- `GET /api/me` returns the signed-in Roblox identity and Silvermart group rank.
- `POST /auth/logout` clears the session.

### Current limitations

This is the authentication foundation, not the completed management backend. It does not yet persist staff actions, training sessions, shifts, moderation records or ranking requests. It does not perform group rank changes. Rank-based page/action permissions still need to be defined and enforced server-side before those tools are enabled. The group membership lookup currently uses Roblox's public group roles endpoint; if Roblox changes or rate-limits that endpoint, the lookup will need to be updated.

Do not add real secrets to GitHub, frontend files, screenshots or chat messages.
