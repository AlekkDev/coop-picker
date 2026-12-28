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

  it('retries on 409 lobby code collision', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('duplicate', { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ code: 'WXYZ' }]), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const code = await createLobbyInSupabase(env, 5);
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
});
