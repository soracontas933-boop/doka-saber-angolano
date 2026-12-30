import { supabase } from "@/integrations/supabase/client";

export interface IllustrationResult {
  url: string;
  thumbnailUrl: string;
  title: string;
  creator: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  source: string;
}

export async function searchIllustrations(query: string, limit = 4): Promise<IllustrationResult[]> {
  const { data, error } = await supabase.functions.invoke("search-illustrations", {
    body: { query, limit },
  });
  if (error) throw error;
  return Array.isArray(data?.results) ? data.results : [];
}

const markerPattern = /\[\[IMG:\s*([^|\]]+?)(?:\s*\|\s*([^\]]+?))?\s*\]\]/gi;

export async function enrichIllustrationMarkers(markdown: string): Promise<string> {
  const markers = [...markdown.matchAll(markerPattern)];
  if (!markers.length) return markdown;
  const unique = [...new Set(markers.map((match) => match[1].trim().toLowerCase()))];
  const found = await Promise.all(unique.map(async (query) => {
    try {
      const results = await searchIllustrations(query, 1);
      return [query, results[0] || null] as const;
    } catch {
      return [query, null] as const;
    }
  }));
  const byQuery = new Map(found);
  return markdown.replace(markerPattern, (_full, rawQuery: string, rawCaption?: string) => {
    const query = rawQuery.trim().toLowerCase();
    const image = byQuery.get(query);
    if (!image) return "";
    const caption = (rawCaption || image.title || rawQuery).trim();
    return `![${caption}](${image.url})\n\n*${image.attribution}*`;
  });
}
