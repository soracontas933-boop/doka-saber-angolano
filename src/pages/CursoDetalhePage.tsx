import { Link, useLocation, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ArrowLeft, BookOpen, ExternalLink, PlayCircle, ShieldCheck, Youtube } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Course } from "./CursosPage";

const CursoDetalhePage = () => {
  const { id } = useParams();
  const location = useLocation();
  const stateCourse = (location.state as { course?: Course } | null)?.course;
  const [course, setCourse] = useState<Course | undefined>(stateCourse);
  const [loading, setLoading] = useState(!stateCourse);

  useEffect(() => {
    if (stateCourse || !id) return;
    const load = async () => {
      if (id.startsWith("yt-")) {
        const { data } = await supabase.functions.invoke("youtube-courses", { body: { limit: 50 } });
        setCourse((data?.courses || []).find((item: Course) => item.id === id));
      } else {
        const { data } = await supabase.from("courses").select("*").eq("id", id).maybeSingle();
        setCourse(data as Course | undefined);
      }
      setLoading(false);
    };
    void load();
  }, [id, stateCourse]);

  if (loading) return <div className="mx-auto max-w-3xl p-8"><div className="h-8 w-40 animate-pulse rounded bg-muted" /><div className="mt-6 aspect-video animate-pulse rounded-2xl bg-muted" /></div>;
  if (!course) return <div className="mx-auto max-w-3xl p-8"><Link to="/cursos" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Voltar aos cursos</Link><div className="mt-8 rounded-2xl border border-dashed p-10 text-center"><BookOpen className="mx-auto h-10 w-10 text-muted-foreground/50" /><h1 className="mt-3 text-xl font-bold">Curso não encontrado</h1><p className="mt-2 text-sm text-muted-foreground">Abre o curso novamente a partir do catálogo.</p></div></div>;

  return <div className="min-h-screen bg-background pb-16"><div className="mx-auto max-w-6xl px-4 py-6"><Link to="/cursos" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Voltar aos cursos</Link><div className="mt-6 grid gap-8 lg:grid-cols-[1.35fr_.65fr]"><div>{course.youtube_video_id ? <div className="aspect-video overflow-hidden rounded-2xl bg-black shadow-2xl"><iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${course.youtube_video_id}`} title={course.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div> : course.asset_url ? <div className="aspect-video overflow-hidden rounded-2xl bg-muted"><iframe className="h-full w-full" src={course.asset_url} title={course.title} /></div> : <div className="flex aspect-video items-center justify-center rounded-2xl bg-muted"><PlayCircle className="h-16 w-16 text-muted-foreground/50" /></div>}<div className="mt-6"><div className="flex flex-wrap gap-2"><Badge>{course.category}</Badge><Badge variant="secondary">{course.is_free ? "Acesso gratuito" : "Curso premium"}</Badge></div><h1 className="mt-3 text-2xl font-bold md:text-4xl">{course.title}</h1><p className="mt-3 text-muted-foreground">{course.description || "Uma formação seleccionada para aprenderes ao teu ritmo."}</p><div className="mt-5 flex items-center gap-2 text-sm text-muted-foreground"><Youtube className="h-4 w-4 text-red-500" /> Por {course.instructor || "Doka Saber Angolano"}</div></div></div><Card className="h-fit rounded-2xl"><CardContent className="space-y-5 p-6"><div><p className="text-sm text-muted-foreground">Investimento</p><p className="mt-1 text-3xl font-bold text-emerald-600">Grátis</p></div><Button className="w-full gap-2" onClick={() => document.querySelector("iframe")?.scrollIntoView({ behavior: "smooth" })}><PlayCircle className="h-4 w-4" /> Assistir agora</Button>{course.youtube_url && <Button variant="outline" className="w-full gap-2" asChild><a href={course.youtube_url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Abrir no YouTube</a></Button>}<div className="border-t pt-4 text-sm text-muted-foreground"><p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Conteúdo incorporado oficialmente</p><p className="mt-3 flex items-center gap-2"><BookOpen className="h-4 w-4" /> Organizado por área de aprendizagem</p></div></CardContent></Card></div></div></div>;
};

export default CursoDetalhePage;
