import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { BookOpen, Clock3, PlayCircle, Search, Sparkles, TrendingUp, Youtube } from "lucide-react";
import { toast } from "sonner";

export interface Course {
  id: string;
  title: string;
  description: string | null;
  category: string;
  thumbnail_url: string | null;
  youtube_video_id: string | null;
  youtube_url: string | null;
  asset_url?: string | null;
  instructor: string | null;
  source_type: "youtube" | "admin";
  is_free: boolean;
  published: boolean;
  created_at?: string;
}

const fallbackCategories = ["Todas", "Tecnologia", "Saúde", "Bem-estar", "Finanças", "Trading", "Negócios", "Educação", "Línguas"];

const CursosPage = () => {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState(fallbackCategories);
  const [activeCategory, setActiveCategory] = useState("Todas");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [{ data: ownCourses }, youtubeResponse] = await Promise.all([
        supabase.from("courses").select("*").eq("published", true).eq("source_type", "admin").order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(100),
        supabase.functions.invoke("youtube-courses", { body: { limit: 50 } }),
      ]);
      const youtubeCourses = (youtubeResponse.data?.courses || []) as Course[];
      const merged = [...((ownCourses || []) as Course[]), ...youtubeCourses];
      setCourses(merged);
      if (youtubeResponse.data?.categories?.length) setCategories(["Todas", ...youtubeResponse.data.categories]);
      if (youtubeResponse.error && !ownCourses?.length) toast.error("Não foi possível carregar os cursos do YouTube. Verifica a configuração da API.");
      setLoading(false);
    };
    void load();
  }, []);

  const filtered = useMemo(() => courses.filter((course) => {
    const matchesCategory = activeCategory === "Todas" || course.category === activeCategory;
    const term = search.toLowerCase().trim();
    return matchesCategory && (!term || course.title.toLowerCase().includes(term) || (course.description || "").toLowerCase().includes(term) || (course.instructor || "").toLowerCase().includes(term));
  }), [courses, activeCategory, search]);

  return (
    <div className="min-h-screen bg-background pb-16">
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-primary text-white">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 md:py-16">
          <Badge className="mb-4 border-white/20 bg-white/10 text-white"><Sparkles className="mr-1 h-3 w-3" /> Cursos gratuitos e próprios</Badge>
          <div className="max-w-3xl">
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Aprende algo novo todos os dias.</h1>
            <p className="mt-4 max-w-2xl text-sm text-white/80 md:text-base">Uma vitrine educativa com cursos seleccionados do YouTube e formações próprias da Doka, organizados por área para encontrares rapidamente o próximo passo.</p>
          </div>
          <div className="mt-8 grid max-w-3xl grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3"><div className="text-2xl font-bold">{courses.length}+</div><div className="text-xs text-white/70">Cursos disponíveis</div></div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3"><div className="text-2xl font-bold">{categories.length - 1}</div><div className="text-xs text-white/70">Áreas de estudo</div></div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-3"><div className="text-2xl font-bold">100%</div><div className="text-xs text-white/70">Acesso gratuito</div></div>
          </div>
          <div className="relative mt-8 max-w-2xl"><Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar cursos, temas ou instrutores..." className="h-14 rounded-2xl border-0 bg-white pl-12 text-foreground shadow-2xl" /></div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4">
        <div className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto border-b bg-background/95 px-4 py-4 backdrop-blur scrollbar-none">
          {categories.map((category) => <Button key={category} size="sm" variant={activeCategory === category ? "default" : "outline"} className="whitespace-nowrap rounded-full" onClick={() => setActiveCategory(category)}>{category}</Button>)}
        </div>
        <div className="flex items-center justify-between py-6"><div><h2 className="text-xl font-bold">Cursos para ti</h2><p className="text-sm text-muted-foreground">{filtered.length} resultados disponíveis</p></div><div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex"><TrendingUp className="h-4 w-4 text-primary" /> Actualização automática</div></div>

        {loading ? <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-72 animate-pulse rounded-2xl bg-muted" />)}</div> : filtered.length === 0 ? <div className="rounded-2xl border border-dashed p-12 text-center"><BookOpen className="mx-auto h-10 w-10 text-muted-foreground/50" /><p className="mt-3 font-medium">Nenhum curso encontrado.</p></div> : <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">{filtered.map((course) => <Card key={course.id} className="group overflow-hidden rounded-2xl border-border/60 transition hover:-translate-y-1 hover:shadow-xl"><button className="w-full text-left" onClick={() => navigate(`/cursos/${course.id}`, { state: { course } })}><div className="relative aspect-video overflow-hidden bg-muted">{course.thumbnail_url ? <img src={course.thumbnail_url} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" /> : <div className="flex h-full items-center justify-center"><PlayCircle className="h-10 w-10 text-muted-foreground" /></div>}<Badge className="absolute left-3 top-3 bg-white/90 text-slate-900">{course.is_free ? "Grátis" : "Premium"}</Badge><span className="absolute bottom-3 right-3 rounded-full bg-black/70 p-2 text-white"><PlayCircle className="h-4 w-4" /></span></div><CardContent className="p-4"><Badge variant="secondary" className="mb-2 text-[10px]">{course.category}</Badge><h3 className="line-clamp-2 min-h-10 font-semibold leading-tight">{course.title}</h3><p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{course.description || "Curso seleccionado para aprendizagem online."}</p><div className="mt-4 flex items-center justify-between text-xs text-muted-foreground"><span className="flex min-w-0 items-center gap-1 truncate"><Youtube className="h-3.5 w-3.5 text-red-500" />{course.instructor || "Doka"}</span><span className="flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" />Online</span></div></CardContent></button></Card>)}</div>}
      </main>
    </div>
  );
};

export default CursosPage;
