import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const categories = [
  { name: "Tecnologia", query: "curso completo tecnologia programação informática" },
  { name: "Saúde", query: "curso completo saúde enfermagem nutrição" },
  { name: "Bem-estar", query: "curso completo bem-estar desenvolvimento pessoal" },
  { name: "Finanças", query: "curso completo educação financeira investimentos" },
  { name: "Trading", query: "curso completo trading análise técnica" },
  { name: "Negócios", query: "curso completo empreendedorismo marketing negócios" },
  { name: "Educação", query: "curso completo educação aprendizagem" },
  { name: "Línguas", query: "curso completo aprender inglês português" },
];

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const apiKey = Deno.env.get("YOUTUBE_API_KEY");
    if (!apiKey) return response({ error: "YOUTUBE_API_KEY não configurada" }, 503);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));
    const limit = Math.min(Math.max(Number(body.limit) || 50, 10), 50);
    const perCategory = Math.max(4, Math.ceil(limit / categories.length));
    const courses: any[] = [];
    const providerErrors: string[] = [];

    for (const category of categories) {
      const url = new URL("https://www.googleapis.com/youtube/v3/search");
      url.searchParams.set("key", apiKey); url.searchParams.set("part", "snippet"); url.searchParams.set("type", "video");
      url.searchParams.set("maxResults", String(Math.min(perCategory, 10))); url.searchParams.set("q", category.query);
      url.searchParams.set("videoEmbeddable", "true"); url.searchParams.set("videoSyndicated", "true"); url.searchParams.set("videoDuration", "long");
      url.searchParams.set("order", "relevance"); url.searchParams.set("relevanceLanguage", "pt");
      const result = await fetch(url);
      if (!result.ok) {
        const details = await result.text().catch(() => "");
        providerErrors.push(`${category.name}: HTTP ${result.status} ${details.slice(0, 240)}`);
        continue;
      }
      const data = await result.json();
      for (const item of data.items || []) {
        const videoId = item.id?.videoId;
        if (!videoId || courses.some((course) => course.youtube_video_id === videoId)) continue;
        courses.push({
          title: item.snippet?.title || "Curso do YouTube", slug: `youtube-${videoId}`, description: item.snippet?.description || "",
          category: category.name, thumbnail_url: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url,
          youtube_video_id: videoId, youtube_url: `https://www.youtube.com/watch?v=${videoId}`, instructor: item.snippet?.channelTitle || "YouTube",
          source_type: "youtube", is_free: true, published: true, language: "pt", updated_at: new Date().toISOString(),
        });
      }
    }

    const { error } = courses.length ? await supabase.from("courses").upsert(courses, { onConflict: "youtube_video_id", ignoreDuplicates: false }) : { error: null };
    if (error) return response({ error: error.message }, 500);
    if (courses.length === 0 && providerErrors.length > 0) {
      return response({ error: "A YouTube API não devolveu cursos.", details: providerErrors.slice(0, 3) }, 502);
    }
    return response({ imported: courses.length, ran_at: new Date().toISOString(), warnings: providerErrors.slice(0, 3) });
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "Falha na sincronização" }, 500);
  }
});
