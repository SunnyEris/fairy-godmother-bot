# 🧚 Fairy Godmother

A small Discord bot that welcomes new players to Eris's one-shot servers.

About every 10 minutes, GitHub runs `welcome.mjs`. The bot looks for members who don't have the welcome role yet, gives them the role, and posts the welcome message. Anyone who joined while it was asleep is caught on the next run, and nobody is greeted twice.

## Files

| File | What it's for |
|---|---|
| `message.json` | The welcome text. Edit it here on GitHub. `{member}` mentions the new player, `{channel:start-here}` links a channel listed in `config.json`. |
| `config.json` | Which servers, welcome channel, role and channel links to use. |
| `avatar.png` | The picture shown in the message. |
| `welcome.mjs` | The bot itself. |
| `.github/workflows/welcome.yml` | The schedule. |

## Adding a new one-shot server

1. Invite the bot to the new server (same invite link).
2. In Server Settings → Roles, drag the bot's role **above** the welcome role.
3. Copy the `Perils and Princesses` block in `config.json` and change the IDs and role name.

## Testing

Actions tab → **Fairy Godmother welcome** → **Run workflow**. Tick *dry run* to see who would be welcomed without posting anything.

The bot's token lives in **Settings → Secrets and variables → Actions** as `DISCORD_TOKEN`. Never put it in a file.
