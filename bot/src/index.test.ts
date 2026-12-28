import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import worker, { verifyDiscordRequest, generateRoomCode, createLobbyInSupabase, type Env } from './index';

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function makeKeyPair() {
  const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  const pubRaw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  return { privateKey: pair.privateKey, publicKeyHex: bytesToHex(pubRaw) };
}

async function signRequest(privateKey: CryptoKey, body: string, timestamp: string) {
  const sig = await crypto.subtle.sign('Ed25519', privateKey, encoder.encode(timestamp + body));
  return bytesToHex(new Uint8Array(sig));
}

function makeEnv(publicKeyHex: string): Env {
  return {
    DISCORD_PUBLIC_KEY: publicKeyHex,
    DISCORD_BOT_TOKEN: 'bot-token',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    APP_BASE_URL: 'https://friendslop.example.com/',
  };
}

describe('Friendslop Time! Worker', () => {
  let keyPair: { privateKey: CryptoKey; publicKeyHex: string };
  let env: Env;

  beforeEach(async () => {
    keyPair = await makeKeyPair();
    env = makeEnv(keyPair.publicKeyHex);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 401 for missing signature', async () => {
    const body = JSON.stringify({ type: 1 });
    const req = new Request('https://worker.example.com/', { method: 'POST', body });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(401);
  });

  it('returns 401 for invalid signature', async () => {
    const body = JSON.stringify({ type: 1 });
    const req = new Request('https://worker.example.com/', {
      method: 'POST',
      body,
      headers: {
        'X-Signature-Ed25519': '00'.repeat(64),
        'X-Signature-Timestamp': '1234567890',
      },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(401);
  });

  it('returns 200 with { type: 1 } for valid signed PING', async () => {
    const body = JSON.stringify({ type: 1 });
    const timestamp = '1700000000';
    const signature = await signRequest(keyPair.privateKey, body, timestamp);
    const req = new Request('https://worker.example.com/', {
      method: 'POST',
      body,
      headers: {
        'X-Signature-Ed25519': signature,
        'X-Signature-Timestamp': timestamp,
      },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: 1 });
  });

  it('creates a lobby and returns an embed + link button for /friendslop', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ code: 'ABCD' }]), { status: 201 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const body = JSON.stringify({ type: 2, data: { name: 'friendslop' } });
    const timestamp = '1700000000';
    const signature = await signRequest(keyPair.privateKey, body, timestamp);
    const req = new Request('https://worker.example.com/', {
      method: 'POST',
      body,
      headers: {
        'X-Signature-Ed25519': signature,
        'X-Signature-Timestamp': timestamp,
      },
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    const payload = (await res.json()) as any;
    expect(payload.type).toBe(4);

    const embed = payload.data.embeds[0];
    expect(embed.title).toBe('Friendslop Time!');
    expect(embed.color).toBe(0x5865f2);

    const button = payload.data.components[0].components[0];
    expect(button.type).toBe(2);
    expect(button.style).toBe(5);
    expect(button.label).toBe('Join Lobby');
    expect(button.url).toMatch(/^https:\/\/friendslop\.example\.com\/#\/lobby\/[A-Z]{4}$/);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.supabase.co/rest/v1/lobbies');
    expect(init.method).toBe('POST');
    const sentBody = JSON.parse(init.body);
    expect(sentBody.code).toMatch(/^[A-Z]{4}$/);
    expect(sentBody.mode).toBe('game');
    expect(sentBody.status).toBe('open');
  });

  it('stores discordChannelId in filters when /friendslop is run in a channel', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ code: 'ABCD' }]), { status: 201 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const body = JSON.stringify({
      type: 2,
      channel_id: '123456789012345678',
      data: { name: 'friendslop' },
    });
    const timestamp = '1700000000';
    const signature = await signRequest(keyPair.privateKey, body, timestamp);
    const req = new Request('https://worker.example.com/', {
      method: 'POST',
      body,
      headers: {
        'X-Signature-Ed25519': signature,
        'X-Signature-Timestamp': timestamp,
      },
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.supabase.co/rest/v1/lobbies');
    const sentBody = JSON.parse(init.body);
    expect(sentBody.filters.discordChannelId).toBe('123456789012345678');
  });

  it('retries on 409 lobby code collision', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('duplicate', { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ code: 'WXYZ' }]), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const code = await createLobbyInSupabase(env, undefined, 5);
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('generateRoomCode produces 4 uppercase letters', () => {
    for (let i = 0; i < 50; i++) {
      expect(generateRoomCode()).toMatch(/^[A-Z]{4}$/);
    }
  });

  it('verifyDiscordRequest rejects malformed hex', async () => {
    const ok = await verifyDiscordRequest('{}', 'zz', '123', keyPair.publicKeyHex);
    expect(ok).toBe(false);
  });

  it('OPTIONS /api/round-summary returns 204 with CORS headers', async () => {
    const req = new Request('https://worker.example.com/api/round-summary', { method: 'OPTIONS' });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
  });

  it('POST /api/round-summary posts Top 5 embed to the lobby Discord channel', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ code: 'ABCD', filters: { discordChannelId: '999888777' } }]), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'msg1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('https://worker.example.com/api/round-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lobbyCode: 'ABCD',
        roundNumber: 3,
        topGames: [
          {
            title: 'Deep Rock Galactic',
            likes: 7,
            played: 7,
            dislikes: 0,
            likePct: 100,
            priceDisplay: '$29.99',
            storeUrl: 'https://store.steampowered.com/app/548430/',
          },
        ],
      }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await res.json()).toEqual({ posted: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [lobbyUrl, lobbyInit] = fetchMock.mock.calls[0];
    expect(lobbyUrl).toBe(
      'https://example.supabase.co/rest/v1/lobbies?code=eq.ABCD&select=code,filters',
    );
    expect(lobbyInit.method).toBe('GET');

    const [discordUrl, discordInit] = fetchMock.mock.calls[1];
    expect(discordUrl).toBe('https://discord.com/api/v10/channels/999888777/messages');
    expect(discordInit.method).toBe('POST');
    expect(discordInit.headers.Authorization).toBe('Bot bot-token');

    const sent = JSON.parse(discordInit.body);
    const embed = sent.embeds[0];
    expect(embed.title).toBe('Friendslop Time! — Round 3 Top 5');
    expect(embed.color).toBe(0xf5a524);
    expect(embed.description).toContain('[Deep Rock Galactic]');
    expect(embed.description).toContain('100%');
    expect(embed.footer.text).toBe('Room ABCD');
  });

  it('POST /api/round-summary returns posted:false when lobby has no discordChannelId', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify([{ code: 'ABCD', filters: { tags: [] } }]), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('https://worker.example.com/api/round-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lobbyCode: 'ABCD', roundNumber: 1, topGames: [] }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const payload = (await res.json()) as any;
    expect(payload.posted).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
