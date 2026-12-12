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
