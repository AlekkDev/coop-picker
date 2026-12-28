const APPLICATION_ID = process.env.DISCORD_APPLICATION_ID;
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const GUILD_ID = process.env.DISCORD_GUILD_ID;

if (!APPLICATION_ID || !BOT_TOKEN) {
  console.error('Missing DISCORD_APPLICATION_ID or DISCORD_BOT_TOKEN environment variables.');
  process.exit(1);
}

const commands = [
  {
    name: 'friendslop',
    description: 'Start a Friendslop Time! co-op game picker lobby',
  },
];

const url = GUILD_ID
  ? `https://discord.com/api/v10/applications/${APPLICATION_ID}/guilds/${GUILD_ID}/commands`
  : `https://discord.com/api/v10/applications/${APPLICATION_ID}/commands`;

const res = await fetch(url, {
  method: 'PUT',
  headers: {
    Authorization: `Bot ${BOT_TOKEN}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(commands),
});

if (!res.ok) {
  const text = await res.text();
  console.error(`Failed to register commands: HTTP ${res.status} ${text}`);
  process.exit(1);
}

const data = await res.json();
console.log(`Registered ${Array.isArray(data) ? data.length : 0} command(s) to ${GUILD_ID ? `guild ${GUILD_ID}` : 'global scope'}.`);
