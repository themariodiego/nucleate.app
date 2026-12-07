# Start a workspace for your chapter

This guide is finished and tested in story 12.5, by following it from nothing. Until then it is an outline of what it must cover.

## What you need
- Who should be the first lead, and their email.
- A name and a short name for the chapter (the short name appears in the address).
- The chapter's home country, as its two-letter code (`DK`, `SE`). The chapter starts in that country's currency; a lead can choose another in the settings.
- For a chapter on the shared deployment: nothing else. The operator runs one command.
- For a chapter that wants its own deployment: a Cloudflare account, a domain, an email provider and about 30 minutes. Every account, setting and cost is listed in the finished guide.

## Steps (to be completed)
1. Create the workspace: `pnpm chapter:create --name "<Chapter>" --slug <short-name> --country <two letters> --lead <email>`.
2. The first lead signs in from the invitation and reviews the starter content: a welcome playbook, an onboarding checklist and three example tasks.
3. Set the chapter's time zone, week start, accent and leaderboard setting.
4. Create teams and invite members.
5. Optional: connect Slack updates; ask your Claude plan's owner to add the connector.

## What your chapter owns
Your members, tasks, playbooks, events, points and settings live in your chapter's own store. No other chapter, and not the operator, can open them. A lead can export everything at any time.
