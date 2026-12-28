export interface Env {
  DISCORD_PUBLIC_KEY: string;
  DISCORD_BOT_TOKEN?: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  APP_BASE_URL: string;
}

const encoder = new TextEncoder();

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function verifyDiscordRequest(
  rawBody: string,
  signatureHex: string | null,
  timestamp: string | null,
  publicKeyHex: string,
): Promise<boolean> {
  if (!signatureHex || !timestamp) return false;
  try {
    const sigBytes = hexToBytes(signatureHex);
    const keyBytes = hexToBytes(publicKeyHex);
    if (!sigBytes || !keyBytes) return false;
    if (sigBytes.length !== 64 || keyBytes.length !== 32) return false;

    const key = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const message = encoder.encode(timestamp + rawBody);
    return await crypto.subtle.verify('Ed25519', key, sigBytes, message);
  } catch {
    return false;
  }
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length) % ROOM_CODE_ALPHABET.length;
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export async function createLobbyInSupabase(
  env: Env,
  channelId?: string,
  maxAttempts = 5,
): Promise<string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!key) {
    throw new Error('Supabase key is not configured (SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY)');
  }
  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const endpoint = `${baseUrl}/rest/v1/lobbies`;

  let lastError = 'unknown error';
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const code = generateRoomCode();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        code,
        mode: 'game',
        status: 'open',
        filters: {
          tags: [],
          freeOnly: false,
          minRating: 0,
          ...(channelId ? { discordChannelId: channelId } : {}),
        },
        seen_item_ids: [],
        vibe_check_item_ids: [],
        round_number: 1,
      }),
    });

    if (res.ok) {
      return code;
    }
    if (res.status === 409) {
      lastError = `duplicate room code ${code}`;
      continue;
    }
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to create lobby in Supabase: HTTP ${res.status} ${text}`.trim());
  }
  throw new Error(`Failed to create lobby after ${maxAttempts} attempts: ${lastError}`);
}

interface DiscordInteraction {
  type: number;
  channel_id?: string;
  data?: { name?: string };
}

interface TopGame {
  title: string;
  likes: number;
  played: number;
  dislikes: number;
  likePct: number;
  priceDisplay: string;
  storeUrl?: string;
}

interface RoundSummaryBody {
  lobbyCode: string;
  roundNumber: number;
  topGames: TopGame[];
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

function corsResponse(body: unknown, status = 200): Response {
  return jsonResponse(body, status, CORS_HEADERS);
}

function formatRoundSummaryEmbed(code: string, roundNumber: number, topGames: TopGame[]) {
  const description =
    topGames.length === 0
      ? 'No games received likes this round.'
      : topGames
          .slice(0, 5)
          .map((g, i) => {
            const title = g.storeUrl ? `[${g.title}](${g.storeUrl})` : g.title;
            return `**#${i + 1}** ${title} — ${g.likes} likes (${g.likePct}%) · ${g.priceDisplay}`;
          })
          .join('\n');

  return {
    color: 0xf5a524,
    title: `Friendslop Time! — Round ${roundNumber} Top 5`,
    description,
    footer: { text: `Room ${code}` },
  };
}

async function handleRoundSummary(request: Request, env: Env): Promise<Response> {
  let body: RoundSummaryBody;
  try {
    body = (await request.json()) as RoundSummaryBody;
  } catch {
    return corsResponse({ error: 'Invalid JSON body' }, 400);
  }

  const code = body?.lobbyCode;
  if (typeof code !== 'string' || !/^[A-Z]{4}$/.test(code)) {
    return corsResponse({ error: 'Invalid lobbyCode' }, 400);
  }

  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!key) {
    return corsResponse({ error: 'Supabase key is not configured' }, 500);
  }

  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(
    `${baseUrl}/rest/v1/lobbies?code=eq.${encodeURIComponent(code)}&select=code,filters`,
    {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    },
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return corsResponse({ error: `Failed to fetch lobby: HTTP ${res.status} ${text}`.trim() }, 502);
  }

  const rows = (await res.json().catch(() => [])) as Array<{ code?: string; filters?: { discordChannelId?: string } }>;
  const lobby = Array.isArray(rows) ? rows[0] : undefined;
  const channelId = lobby?.filters?.discordChannelId;

  if (!channelId || !env.DISCORD_BOT_TOKEN) {
    return corsResponse({ posted: false, reason: 'no_discord_channel' });
  }

  const embed = formatRoundSummaryEmbed(code, body.roundNumber, Array.isArray(body.topGames) ? body.topGames : []);

  const discordRes = await fetch(
    `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ embeds: [embed] }),
    },
  );

  if (!discordRes.ok) {
    const text = await discordRes.text().catch(() => '');
    return corsResponse({ error: `Discord API failure: HTTP ${discordRes.status} ${text}`.trim() }, 502);
  }

  return corsResponse({ posted: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/round-summary') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (request.method === 'POST') {
        return handleRoundSummary(request, env);
      }
      return new Response('Method Not Allowed', { status: 405, headers: CORS_HEADERS });
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true });
    }
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const rawBody = await request.text();
    const signature = request.headers.get('X-Signature-Ed25519');
    const timestamp = request.headers.get('X-Signature-Timestamp');

    const valid = await verifyDiscordRequest(rawBody, signature, timestamp, env.DISCORD_PUBLIC_KEY);
    if (!valid) {
      return new Response('Invalid request signature', { status: 401 });
    }

    let interaction: DiscordInteraction;
    try {
      interaction = JSON.parse(rawBody) as DiscordInteraction;
    } catch {
      return new Response('Invalid JSON body', { status: 400 });
    }

    if (interaction.type === 1) {
      return jsonResponse({ type: 1 });
    }

    if (interaction.type === 2 && interaction.data?.name === 'friendslop') {
      const code = await createLobbyInSupabase(env, interaction.channel_id);
      const inviteUrl = `${env.APP_BASE_URL.replace(/\/+$/, '')}/#/lobby/${code}`;
      return jsonResponse({
        type: 4,
        data: {
          embeds: [
            {
              title: 'Friendslop Time!',
              description: `Room code: \`${code}\`\nHop in and vote on tonight's co-op game!`,
              color: 0x5865f2,
            },
          ],
          components: [
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 5,
                  label: 'Join Lobby',
                  url: inviteUrl,
                },
              ],
            },
          ],
        },
      });
    }

    return jsonResponse({
      type: 4,
      data: {
        content: 'Unknown command.',
        flags: 64,
      },
    });
  },
};
