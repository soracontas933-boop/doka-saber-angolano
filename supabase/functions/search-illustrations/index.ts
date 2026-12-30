import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Illustration = {
  url: string;
  thumbnailUrl: string;
  title: string;
  creator: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  source: "Openverse" | "Wikimedia Commons";
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, serviceRoleKey);

function normalizeQuery(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

function openverseResult(item: unknown): Illustration | null {
  const data = asRecord(item);
  const url = asString(data.url);
  const thumbnail = asString(data.thumbnail);
  if (!url || !thumbnail) return null;
  const license = asString(data.license).toLowerCase();
  const allowed = ["cc0", "by", "by-sa", "pdm", "publicdomain"].some((part) => license.includes(part));
  if (!allowed) return null;
  const creator = asString(data.creator, "Autor não identificado");
  const title = asString(data.title, "Ilustração educativa");
  return {
    url,
    thumbnailUrl: thumbnail,
    title,
    creator,
    license: asString(data.license, "Licença aberta"),
    licenseUrl: asString(data.license_url, "https://creativecommons.org/share-your-work/cclicenses/"),
    attribution: `Imagem: ${title} — ${creator} (${asString(data.license, "licença aberta")}), via Openverse`,
    source: "Openverse",
  };
}

function wikimediaResult(item: unknown): Illustration | null {
  const data = asRecord(item);
  const imageInfo = Array.isArray(data.imageinfo) ? asRecord(data.imageinfo[0]) : {};
  const url = asString(imageInfo.url);
  const thumbnail = asString(imageInfo.thumburl);
  if (!url || !thumbnail) return null;
  const meta = asRecord(imageInfo.extmetadata);
  const creator = asString(asRecord(meta.Artist).value, "Autor não identificado").replace(/<[^>]+>/g, "");
  const license = asString(asRecord(meta.LicenseShortName).value, "Licença Wikimedia").replace(/<[^>]+>/g, "");
  const title = asString(data.title, "File:Ilustração educativa").replace(/^File:/, "");
  return {
    url,
    thumbnailUrl: thumbnail,
    title,
    creator,
    license,
    licenseUrl: asString(asRecord(meta.LicenseUrl).value, "https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia"),
    attribution: `Imagem: ${title} — ${creator} (${license}), via Wikimedia Commons`,
    source: "Wikimedia Commons",
  };
}

async function searchOpenverse(query: string): Promise<Illustration[]> {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.searchParams.set("q", query);
  url.searchParams.set("page_size", "8");
  url.searchParams.set("license_type", "commercial");
  url.searchParams.set("size", "medium,large");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Openverse ${response.status}`);
  const data = await response.json();
  return (data.results || []).map(openverseResult).filter(Boolean).slice(0, 4) as Illustration[];
}

async function searchWikimedia(query: string): Promise<Illustration[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", query);
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", "8");
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|size|extmetadata");
  url.searchParams.set("iiurlwidth", "1000");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Wikimedia ${response.status}`);
  const data = await response.json();
  return Object.values(data.query?.pages || {}).map(wikimediaResult).filter(Boolean).slice(0, 4) as Illustration[];
}

serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await request.json();
    const query = normalizeQuery(body?.query || "");
    const limit = Math.min(Math.max(Number(body?.limit) || 4, 1), 4);
    if (!query) return new Response(JSON.stringify({ results: [] }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const cached = await admin.from("image_cache").select("results, expires_at").eq("query_normalized", query).maybeSingle();
    if (cached.data && new Date(cached.data.expires_at).getTime() > Date.now()) {
      return new Response(JSON.stringify({ results: (cached.data.results || []).slice(0, limit), cached: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    let results: Illustration[] = [];
    try { results = await searchOpenverse(query); } catch (error) { console.warn("Openverse indisponível", error); }
    if (results.length < limit) {
      try { results = [...results, ...(await searchWikimedia(query))].filter((item, index, all) => all.findIndex((x) => x.url === item.url) === index).slice(0, limit); } catch (error) { console.warn("Wikimedia indisponível", error); }
    }

    await admin.from("image_cache").upsert({ query_normalized: query, results, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 30 * 86400000).toISOString() }, { onConflict: "query_normalized" });
    return new Response(JSON.stringify({ results, cached: false }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("search-illustrations", error);
    return new Response(JSON.stringify({ results: [], error: "image_search_unavailable" }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
