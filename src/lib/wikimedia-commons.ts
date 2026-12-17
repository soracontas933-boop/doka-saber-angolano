export interface WikimediaImageResult {
  pageId: number;
  title: string;
  description: string;
  thumbnailUrl: string;
  originalUrl: string;
  pageUrl: string;
  author: string;
  license: string;
  licenseUrl: string;
  altText: string;
  hasVerifiedAttribution: boolean;
}

interface WikimediaApiResponse {
  query?: {
    pages?: Record<string, {
      pageid?: number;
      title?: string;
      fullurl?: string;
      imageinfo?: Array<{
        thumburl?: string;
        url?: string;
        extmetadata?: Record<string, { value?: string; source?: string }>;
      }>;
    }>;
  };
  error?: { info?: string };
}

const API_URL = "https://commons.wikimedia.org/w/api.php";

function stripHtml(value: string | undefined) {
  return (value || "")
    .replace(/<br\s*\/?>(\s*)/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .trim();
}

function metadata(info: Record<string, { value?: string; source?: string }> | undefined, key: string) {
  return stripHtml(info?.[key]?.value);
}

function buildSearchTerms(title: string, content: string, discipline: string, className: string) {
  const cleanTitle = title.replace(/[#*_\[\]{}]/g, " ").replace(/\s+/g, " ").trim();
  const cleanContent = content.replace(/[#*_\[\]{}]/g, " ").replace(/\s+/g, " ").trim();
  const words = cleanContent.split(" ").filter((word) => word.length > 4).slice(0, 5).join(" ");
  const base = [cleanTitle, discipline, className].filter(Boolean).join(" ");
  return [base, `${base} ${words}`, `${cleanTitle} educational diagram`].filter(Boolean);
}

function mapResult(page: NonNullable<NonNullable<WikimediaApiResponse["query"]>["pages"]>[string]): WikimediaImageResult | null {
  const info = page.imageinfo?.[0];
  if (!info?.thumburl || !info.url || !page.pageid || !page.title) return null;
  const ext = info.extmetadata;
  const pageUrl = page.fullurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`;
  const author = metadata(ext, "Artist") || metadata(ext, "Credit");
  const license = metadata(ext, "LicenseShortName") || metadata(ext, "UsageTerms");
  const licenseUrl = metadata(ext, "LicenseUrl");
  const description = metadata(ext, "ImageDescription") || page.title.replace(/^File:/, "");
  const altText = description || `Imagem relacionada com ${page.title.replace(/^File:/, "")}`;

  return {
    pageId: page.pageid,
    title: page.title.replace(/^File:/, ""),
    description,
    thumbnailUrl: info.thumburl,
    originalUrl: info.url,
    pageUrl,
    author,
    license,
    licenseUrl,
    altText,
    hasVerifiedAttribution: Boolean(author && license && pageUrl),
  };
}

export async function searchWikimediaCommons(
  title: string,
  content: string,
  discipline: string,
  className: string,
  customTerms?: string,
): Promise<WikimediaImageResult[]> {
  const termsList = customTerms?.trim()
    ? [customTerms.trim()]
    : buildSearchTerms(title, content, discipline, className);

  for (const terms of termsList) {
    const params = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrsearch: terms,
      gsrnamespace: "6",
      gsrlimit: "5",
      prop: "imageinfo",
      iiprop: "url|extmetadata",
      iiurlwidth: "500",
      format: "json",
      origin: "*",
    });
    const response = await fetch(`${API_URL}?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Wikimedia Commons respondeu com ${response.status}.`);
    const data = (await response.json()) as WikimediaApiResponse;
    if (data.error?.info) throw new Error(data.error.info);
    const results = Object.values(data.query?.pages || {})
      .map(mapResult)
      .filter((result): result is WikimediaImageResult => Boolean(result));
    if (results.length) return results;
  }
  return [];
}

export function createWikimediaMarkdown(image: WikimediaImageResult) {
  const attribution = [
    `Fonte: [Wikimedia Commons](${image.pageUrl})`,
    image.author ? `Autor/crédito: ${image.author}` : "Autor/crédito: não informado; verificar na página original",
    image.license ? `Licença: ${image.license}${image.licenseUrl ? ` ([detalhes](${image.licenseUrl}))` : ""}` : "Licença: não informada; verificar na página original",
  ].join(" | ");
  return `![${image.altText}](${image.thumbnailUrl})\n\n*${attribution}*`;
}
