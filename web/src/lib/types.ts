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

export type LobbyFilters = {
  tags: string[];
  freeOnly: boolean;
  minRating: number;
  owners?: FilterOwners;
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
  onlineAt: string;
};

export const DEFAULT_FILTERS: LobbyFilters = {
  tags: [],
  freeOnly: false,
  minRating: 0,
};
