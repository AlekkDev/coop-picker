const AVATAR_EMOJIS = ['🦝', '🐸', '🦆', '👾', '🧀', '🦖', '🐙', '🦥', '🤖', '🦊', '🐝', '🍄'] as const;

const AVATAR_BG_CLASSES = [
  'bg-[#1F2229] border border-[#2A2E37] border-t-[#F5A524]/40',
  'bg-[#1F2229] border border-[#2A2E37] border-t-[#9CA3AF]/35',
  'bg-[#1F2229] border border-[#2A2E37] border-t-[#F5A524]/25',
  'bg-[#1F2229] border border-[#2A2E37] border-t-[#9CA3AF]/25',
] as const;

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getPlayerBadge(playerName: string): { emoji: string; bgClass: string } {
  const key = playerName.trim().toLowerCase() || 'slop';
  const hash = hashString(key);
  return {
    emoji: AVATAR_EMOJIS[hash % AVATAR_EMOJIS.length],
    bgClass: AVATAR_BG_CLASSES[(hash >>> 4) % AVATAR_BG_CLASSES.length],
  };
}

export const GOOFY_QUIPS: readonly string[] = [
  'Four braincells, one shared Steam library',
  'Scientifically unhinged co-op',
  'No logins, just chaos',
  'Democracy, but for cursed physics games',
  'Stop scrolling Steam for 45 minutes',
  'Six games enter, one friendship leaves',
  'Vote now, blame each other later',
  'Your backlog called. It wants revenge',
];

export type RecencyTone = 'fresh' | 'recent' | 'classic';

export function getRecencyBadge(
  releaseDate: string | null,
): { label: string; tone: RecencyTone } | null {
  if (!releaseDate) return null;
  const released = new Date(releaseDate);
  if (Number.isNaN(released.getTime())) return null;

  const now = new Date();
  const monthsAgo =
    (now.getFullYear() - released.getFullYear()) * 12 + (now.getMonth() - released.getMonth());

  if (monthsAgo <= 6) return { label: 'Fresh out', tone: 'fresh' };
  if (monthsAgo <= 12) return { label: 'New-ish', tone: 'recent' };
  if (monthsAgo > 24) return { label: 'Certified classic', tone: 'classic' };
  return null;
}

export function SlopMascot({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Friendslop Time mascot"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Flat amber body */}
      <path
        d="M32 6c14.2 0 24.5 9.4 24.5 22.8C56.5 43.6 46.4 58 32 58S7.5 43.6 7.5 28.8C7.5 15.4 17.8 6 32 6Z"
        fill="#F5A524"
        stroke="#16181D"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Dark visor band */}
      <rect
        x="13"
        y="23"
        width="38"
        height="20"
        rx="10"
        fill="#16181D"
        stroke="#16181D"
        strokeWidth="3.5"
      />
      {/* Googly eyes, slightly off-center pupils */}
      <circle cx="24" cy="33" r="6.2" fill="#F3F4F6" />
      <circle cx="40" cy="33" r="6.2" fill="#F3F4F6" />
      <circle cx="25.6" cy="34.6" r="2.7" fill="#16181D" />
      <circle cx="41.4" cy="31.8" r="2.7" fill="#16181D" />
      {/* Cheeky grin */}
      <path
        d="M24 48.5c2.6 3 5.2 4.4 8 4.4s5.4-1.4 8-4.4"
        stroke="#16181D"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
