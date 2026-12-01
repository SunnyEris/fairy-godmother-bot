// Fairy Godmother — welcomes new members to a Discord server.
// Runs on a schedule (GitHub Actions). Each run:
//   1. lists the server's members,
//   2. finds people who don't have the welcome role yet (not bots, not the owner),
//   3. gives them the role, then posts the welcome message.
// The role is how the bot remembers who it has already welcomed,
// so nobody is greeted twice, and anyone who joined while it was asleep is caught up.

import { readFile } from "node:fs/promises";

const API = "https://discord.com/api/v10";
const TOKEN = process.env.DISCORD_TOKEN;
if (!TOKEN) {
  console.error("Missing DISCORD_TOKEN secret.");
  process.exit(1);
}

const config = JSON.parse(await readFile(new URL("./config.json", import.meta.url), "utf8"));
const message = JSON.parse(await readFile(new URL("./message.json", import.meta.url), "utf8"));
const DRY_RUN = process.env.DRY_RUN === "true";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function discord(method, path, body) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bot ${TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "FairyGodmotherBot (github-actions, 1.0)",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429) {
      const data = await res.json().catch(() => ({}));
      await sleep(((data.retry_after ?? 1) * 1000) + 250);
      continue;
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
    }
    return res.status === 204 ? null : res.json();
  }
  throw new Error(`${method} ${path} -> still rate limited after 5 tries`);
}

// Replace {member}, {server} and {channel:name} placeholders.
function fill(text, member, guild, server) {
  return text
    .replaceAll("{member}", `<@${member.user.id}>`)
    .replaceAll("{name}", member.nick || member.user.global_name || member.user.username)
    .replaceAll("{server}", guild.name)
    .replace(/\{channel:([^}]+)\}/g, (_, key) => {
      const id = server.channels?.[key];
      return id ? `<#${id}>` : `#${key}`;
    });
}

function buildMessage(member, guild, server) {
  // Small picture in the corner: message.json "thumbnail", or else the bot's own avatar.
  const thumb = message.thumbnail || botAvatarUrl;

  const embed = {
    title: fill(message.title, member, guild, server),
    description: fill(message.lines.join("\n"), member, guild, server),
    color: parseInt((message.color || "#e75480").replace("#", ""), 16),
  };
  if (thumb) embed.thumbnail = { url: thumb };
  if (message.image) embed.image = { url: message.image };
  if (message.footer) embed.footer = { text: fill(message.footer, member, guild, server) };

  return {
    content: fill(message.greeting, member, guild, server),
    embeds: [embed],
    allowed_mentions: { users: [member.user.id] },
  };
}

async function listMembers(guildId) {
  const all = [];
  let after = "0";
  while (true) {
    const page = await discord("GET", `/guilds/${guildId}/members?limit=1000&after=${after}`);
    all.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  return all;
}

async function runForServer(server) {
  const guild = await discord("GET", `/guilds/${server.guildId}`);
  const members = await listMembers(server.guildId);
  const skip = new Set([guild.owner_id, ...(server.skipUserIds || [])]);

  // The role can be given by ID or by name.
  if (!server.roleId) {
    const role = guild.roles.find((r) => r.name === server.roleName);
    if (!role) throw new Error(`No role named "${server.roleName}" in ${guild.name}.`);
    server.roleId = role.id;
  }

  const newcomers = members.filter(
    (m) =>
      !m.user.bot &&
      !m.pending && // still on Discord's rules screen
      !skip.has(m.user.id) &&
      !m.roles.includes(server.roleId)
  );

  console.log(`${guild.name}: ${members.length} members, ${newcomers.length} to welcome.`);

  for (const member of newcomers) {
    const who = member.user.username;
    if (DRY_RUN) {
      console.log(`[dry run] would welcome ${who}`);
      continue;
    }
    // Role first: if the message fails, we don't want to greet them again every run.
    await discord("PUT", `/guilds/${server.guildId}/members/${member.user.id}/roles/${server.roleId}`);
    await discord("POST", `/channels/${server.welcomeChannelId}/messages`, buildMessage(member, guild, server));
    console.log(`Welcomed ${who}.`);
    await sleep(1000);
  }
}

// The bot's own profile picture, used as the message thumbnail.
const me = await discord("GET", "/users/@me");
const botAvatarUrl = me.avatar
  ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=256`
  : undefined;

let failed = false;
for (const server of config.servers) {
  try {
    await runForServer(server);
  } catch (err) {
    failed = true;
    console.error(`Problem with server ${server.guildId}:`, err.message);
  }
}
process.exit(failed ? 1 : 0);
