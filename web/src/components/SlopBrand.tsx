const AVATAR_EMOJIS = ['🦝', '🐸', '🦆', '👾', '🧀', '🦖', '🐙', '🦥', '🤖', '🦊', '🐝', '🍄'] as const;

const AVATAR_BG_CLASSES = [
  'bg-lime-400/15 ring-lime-400/30',
  'bg-[#5865f2]/20 ring-[#5865f2]/40',
  'bg-amber-400/15 ring-amber-400/30',
  'bg-rose-400/15 ring-rose-400/30',
  'bg-cyan-400/15 ring-cyan-400/30',
  'bg-violet-400/15 ring-violet-400/30',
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
  '4 braincells, 1 Steam library',
  'Scientifically unhinged co-op',
  'Zero login friction, maximum chaos',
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

  if (monthsAgo <= 6) return { label: 'FRESH SLOP', tone: 'fresh' };
  if (monthsAgo <= 12) return { label: 'NEW-ISH', tone: 'recent' };
  if (monthsAgo > 24) return { label: 'CERTIFIED CLASSIC', tone: 'classic' };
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
      {/* Goofy slime blob body */}
      <path
        d="M32 5c14.5 0 25 9.6 25 23.5C57 44 46.5 59 32 59S7 44 7 28.5C7 14.6 17.5 5 32 5Z"
        fill="#a3e635"
        stroke="#0b0d14"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Glossy highlight */}
      <path
        d="M19 17c3.2-4.2 8.4-6.6 13.6-6.4"
        stroke="#e8ffb0"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Blurple controller visor */}
      <rect
        x="13"
        y="24"
        width="38"
        height="20"
        rx="10"
        fill="#5865f2"
        stroke="#0b0d14"
        strokeWidth="3.5"
      />
      {/* Googly eyes */}
      <circle cx="24" cy="34" r="6.5" fill="#ffffff" stroke="#0b0d14" strokeWidth="2.5" />
      <circle cx="40" cy="34" r="6.5" fill="#ffffff" stroke="#0b0d14" strokeWidth="2.5" />
      <circle cx="25.5" cy="35.5" r="2.8" fill="#0b0d14" />
      <circle cx="41.5" cy="33" r="2.8" fill="#0b0d14" />
      {/* Goofy grin */}
      <path
        d="M24 49c2.6 3 5.2 4.4 8 4.4s5.4-1.4 8-4.4"
        stroke="#0b0d14"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Tiny tongue */}
      <path d="M30 53.4c1.3 1.6 2.7 1.6 4 0" stroke="#fb7185" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
