import { supabase } from './supabase';
import type { CatalogItem, PickerMode, ScreenshotItem, SteamReviewSummary, TrailerItem } from './types';

type CatalogRow = {
  id: string;
  mode: PickerMode;
  external_id: string;
  title: string;
  short_description: string;
  release_date: string | null;
  release_date_label: string;
  price_display: string;
  is_free: boolean;
  rating: number | string | null;
  tags: string[] | null;
  header_image: string;
  screenshots: ScreenshotItem[] | null;
  trailers: TrailerItem[] | null;
  store_url: string;
  popularity_score: number;
};

function mapRow(row: CatalogRow, reviewsById: Map<string, SteamReviewSummary>): CatalogItem {
  const reviews = reviewsById.get(row.id);
  const item: CatalogItem = {
    id: row.id,
    mode: row.mode,
    externalId: row.external_id,
    title: row.title,
    shortDescription: row.short_description,
    releaseDate: row.release_date,
    releaseDateLabel: row.release_date_label,
    priceDisplay: row.price_display,
    isFree: row.is_free,
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    tags: row.tags ?? [],
    headerImage: row.header_image,
    screenshots: row.screenshots ?? [],
    trailers: row.trailers ?? [],
    storeUrl: row.store_url,
    popularityScore: row.popularity_score,
  };
  if (reviews) {
    item.reviews = reviews;
  }
  return item;
}

async function loadStaticCatalog(): Promise<CatalogItem[]> {
  try {
    const response = await fetch('./catalog/games.json');
    if (!response.ok) {
      return [];
    }
    const parsed = (await response.json()) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed as CatalogItem[];
  } catch {
    return [];
  }
}

function buildReviewsById(items: CatalogItem[]): Map<string, SteamReviewSummary> {
  const map = new Map<string, SteamReviewSummary>();
  for (const item of items) {
    if (item && typeof item.id === 'string' && item.reviews) {
      map.set(item.id, item.reviews);
    }
  }
  return map;
}

export async function loadCatalog(mode: PickerMode = 'game'): Promise<CatalogItem[]> {
  // Always fetch the static JSON so we can merge `reviews` even when rows
  // come from Supabase (catalog_items has no `reviews` column).
  const staticItems = await loadStaticCatalog();
  const reviewsById = buildReviewsById(staticItems);

  if (supabase) {
    const { data, error } = await supabase
      .from('catalog_items')
      .select('*')
      .eq('mode', mode)
      .order('popularity_score', { ascending: false });

    if (!error && data && data.length > 0) {
      return (data as CatalogRow[]).map((row) => mapRow(row, reviewsById));
    }
  }

  return staticItems.filter((item) => item.mode === mode);
}

export function extractAvailableTags(items: CatalogItem[], maxTags = 24): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const tag of item.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxTags)
    .map(([tag]) => tag);
}
