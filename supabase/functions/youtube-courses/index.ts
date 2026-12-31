import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const apiKey = Deno.env.get("YOUTUBE_API_KEY");
    if (!apiKey) return json({ error: "YOUTUBE_API_KEY não configurada no Supabase." }, 503);

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const requestedCategory = typeof body.category === "string" ? body.category : "Todas";
    const limit = Math.min(Math.max(Number(body.limit) || 50, 10), 50);
    const selected = requestedCategory === "Todas" ? categories : categories.filter((item) => item.name === requestedCategory);
    const perCategory = Math.max(4, Math.ceil(limit / Math.max(selected.length, 1)));
    const found: any[] = [];
    const providerErrors: string[] = [];

    for (const category of selected) {
      const search = new URL("https://www.googleapis.com/youtube/v3/search");
      search.searchParams.set("key", apiKey);
      search.searchParams.set("part", "snippet");
      search.searchParams.set("type", "video");
      search.searchParams.set("maxResults", String(Math.min(perCategory, 10)));
      search.searchParams.set("q", category.query);
      search.searchParams.set("videoEmbeddable", "true");
      search.searchParams.set("videoSyndicated", "true");
      search.searchParams.set("videoDuration", "long");
      search.searchParams.set("order", "relevance");
      search.searchParams.set("relevanceLanguage", "pt");
      const response = await fetch(search);
      if (!response.ok) {
        const details = await response.text().catch(() => "");
        providerErrors.push(`${category.name}: HTTP ${response.status} ${details.slice(0, 240)}`);
        continue;
      }
      const data = await response.json();
      for (const item of data.items || []) {
        const videoId = item.id?.videoId;
        if (!videoId || found.some((course) => course.youtube_video_id === videoId)) continue;
        found.push({
          id: `yt-${videoId}`,
          title: item.snippet?.title || "Curso do YouTube",
          description: item.snippet?.description || "",
          category: category.name,
          thumbnail_url: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url,
          youtube_video_id: videoId,
          youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
          instructor: item.snippet?.channelTitle || "YouTube",
          source_type: "youtube",
          is_free: true,
          published: true,
          created_at: item.snippet?.publishedAt,
        });
      }
    }

    if (found.length === 0 && providerErrors.length > 0) {
      return json({ error: "A YouTube API não devolveu cursos.", details: providerErrors.slice(0, 3), categories: categories.map((item) => item.name) }, 502);
    }
    return json({ courses: found.slice(0, limit), categories: categories.map((item) => item.name), refreshed_at: new Date().toISOString(), warnings: providerErrors.slice(0, 3) });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Falha ao carregar cursos" }, 500);
  }
});
