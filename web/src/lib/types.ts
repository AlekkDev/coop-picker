export type PickerMode = 'game' | 'movie';

export type VoteOption = 'like' | 'played' | 'dislike';

export type LobbyStatus = 'open' | 'vibe_check' | 'locked' | 'closed';

export type ScreenshotItem = {
  full: string;
  thumb: string;
};

export type TrailerItem = {
  type: 'steam' | 'youtube';
  url: string;
  poster?: string;
  name?: string;
};

export type SteamReview = {
  id: string;
  votedUp: boolean;
  text: string;
  playtimeHours: number;
  votesUp: number;
};

export type SteamReviewSummary = {
  scoreDesc: string; // e.g. "Overwhelmingly Positive"
  positivePct: number; // 0-100
  totalReviews: number;
  topPositive: SteamReview[];
  topNegative: SteamReview[];
};

export type CatalogItem = {
  id: string;
  mode: PickerMode;
  externalId: string;
  title: string;
  shortDescription: string;
  releaseDate: string | null;
  releaseDateLabel: string;
  priceDisplay: string;
  isFree: boolean;
  rating: number | null;
  tags: string[];
  headerImage: string;
  screenshots: ScreenshotItem[];
  trailers: TrailerItem[];
  storeUrl: string;
  popularityScore: number;
  reviews?: SteamReviewSummary;
};

export type FilterOwner = {
  playerId: string;
  playerName: string;
  avatar?: string;
};

export type FilterOwners = {
  freeOnly?: FilterOwner;
  minRating?: FilterOwner;
  tags?: Record<string, FilterOwner>;
};

export type CarouselSyncState = {
  turnStartedAt: string; // ISO timestamp
  durationSec: number; // seconds for this turn (default 30)
  paused: boolean;
  pausedRemainingSec?: number;
  pausedBy?: FilterOwner | null;
  skipVoterIds: string[];
  endQueueVoterIds?: string[];
  queueEnded?: boolean;
};

export type LobbyFilters = {
  tags: string[];
  freeOnly: boolean;
  minRating: number;
  owners?: FilterOwners;
  carousel?: CarouselSyncState;
  discordChannelId?: string;
};

export type Lobby = {
  code: string;
  mode: PickerMode;
  status: LobbyStatus;
  currentItemId: string | null;
  vibeCheckItemIds: string[];
  seenItemIds: string[];
  filters: LobbyFilters;
  roundNumber: number;
  createdAt: string;
  updatedAt: string;
};

export type LobbyVote = {
  lobbyCode: string;
  itemId: string;
  playerId: string;
  playerName: string;
  vote: VoteOption;
};

export type PresencePlayer = {
  playerId: string;
  playerName: string;
  avatar?: string;
  ready?: boolean;
  afk?: boolean;
  onlineAt: string;
};

export const DEFAULT_FILTERS: LobbyFilters = {
  tags: [],
  freeOnly: false,
  minRating: 0,
};

