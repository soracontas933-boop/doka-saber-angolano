import { generateWithGroq, prompts, DOKA_SYSTEM_PROMPT } from "@/lib/ai-service";
import type { Subtema } from "@/components/trabalho/SubtemasEditor";
import { validarBibliografia } from "@/lib/referencias-reais";
import { createWikimediaMarkdown, searchWikimediaCommons } from "@/lib/wikimedia-commons";

export interface TrabalhoGenerationInput {
  tema: string;
  disciplina: string;
  classe: string;
  paginas: number;
  elementosVisuais: number;
  incluirCitacoes: boolean;
}

export interface TrabalhoGenerationSnapshot {
  id: string;
  status: "idle" | "running" | "completed" | "failed";
  etapa: string;
  subtemas: Subtema[];
  error?: string;
  updatedAt: number;
}

type Listener = (snapshot: TrabalhoGenerationSnapshot) => void;

const STORAGE_PREFIX = "doka_trabalho_generation:";
const activeJobs = new Map<string, { snapshot: TrabalhoGenerationSnapshot; listeners: Set<Listener> }>();

function storageKey(id: string) {
  return `${STORAGE_PREFIX}${id}`;
}

function persist(id: string, snapshot: TrabalhoGenerationSnapshot) {
  try {
    localStorage.setItem(storageKey(id), JSON.stringify(snapshot));
  } catch (error) {
    console.warn("Não foi possível guardar o progresso da geração:", error);
  }
}

function publish(id: string, patch: Partial<TrabalhoGenerationSnapshot>) {
  const job = activeJobs.get(id);
  if (!job) return;
  job.snapshot = { ...job.snapshot, ...patch, updatedAt: Date.now() };
  persist(id, job.snapshot);
  job.listeners.forEach((listener) => listener(job.snapshot));
}

function getOrRestore(id: string): TrabalhoGenerationSnapshot | null {
  const active = activeJobs.get(id);
  if (active) return active.snapshot;
  try {
    const raw = localStorage.getItem(storageKey(id));
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as TrabalhoGenerationSnapshot;
    activeJobs.set(id, { snapshot, listeners: new Set() });
    return snapshot;
  } catch {
    return null;
  }
}

export function getTrabalhoGenerationSnapshot(id: string): TrabalhoGenerationSnapshot | null {
  return getOrRestore(id);
}

export function subscribeTrabalhoGeneration(id: string, listener: Listener) {
  const snapshot = getOrRestore(id);
  if (!snapshot) return () => undefined;
  const job = activeJobs.get(id)!;
  job.listeners.add(listener);
  listener(snapshot);
  return () => job.listeners.delete(listener);
}

function wordsTarget(input: TrabalhoGenerationInput, subtema: Subtema, totalCapitulos: number) {
  if (subtema.tipo === "introducao") return Math.max(450, Math.round(input.paginas * 55));
  if (subtema.tipo === "conclusao") return Math.max(350, Math.round(input.paginas * 45));
  if (subtema.tipo === "bibliografia") return 0;
  const pagesPerChapter = Math.max(1.5, (input.paginas * 0.7) / Math.max(1, totalCapitulos));
  return Math.max(650, Math.round(pagesPerChapter * 320));
}

async function generateSubtemaContent(
  input: TrabalhoGenerationInput,
  subtema: Subtema,
  index: number,
  subtemas: Subtema[],
) {
  const totalCapitulos = subtemas.filter((item) => item.tipo === "capitulo").length;
  const targetWords = wordsTarget(input, subtema, totalCapitulos);
  const contexto = subtemas
    .filter((item) => item.status === "gerado" && item.id !== subtema.id)
    .map((item) => `${item.titulo}: ${item.conteudo.slice(0, 500)}`)
    .join("\n");
  const bibliografia = subtemas.find((item) => item.tipo === "bibliografia" && item.status === "gerado")?.conteudo;

  const prompt = prompts.subtema({
    temaGeral: input.tema,
    tituloSubtema: subtema.titulo,
    tipoSubtema: subtema.tipo,
    disciplina: input.disciplina,
    classe: input.classe,
    posicao: index + 1,
    totalSubtemas: subtemas.length,
    contexto: contexto || undefined,
    bibliografia,
    incluirCitacoes: input.incluirCitacoes,
    palavrasMinimas: targetWords,
    elementosVisuais: subtema.tipo === "capitulo" ? input.elementosVisuais : 0,
  });

  let content = await generateWithGroq(DOKA_SYSTEM_PROMPT, prompt, Math.max(6000, targetWords * 2), 0.62);
  if (subtema.tipo === "bibliografia") content = validarBibliografia(content, input.disciplina);

  // As imagens não devem ficar apenas como uma recomendação textual. Quando o
  // utilizador pede elementos visuais, procura e incorpora uma imagem real com
  // atribuição verificável; se a pesquisa falhar, o texto continua disponível.
  if (subtema.tipo === "capitulo" && input.elementosVisuais > 0 && !/!\[[^\]]*\]\(https?:\/\/[^\s)]+\)/.test(content)) {
    try {
      const results = await searchWikimediaCommons(
        subtema.titulo,
        content.slice(0, 2500),
        input.disciplina,
        input.classe,
      );
      const verified = results.find((result) => result.hasVerifiedAttribution);
      if (verified) {
        content = `${content.trim()}\n\n${createWikimediaMarkdown(verified)}`;
      }
    } catch (error) {
      console.warn("Não foi possível incorporar uma imagem Wikimedia neste capítulo:", error);
    }
  }

  return content;
}

async function runJob(id: string, input: TrabalhoGenerationInput) {
  const job = activeJobs.get(id);
  if (!job) return;
  const current = job.snapshot.subtemas;
  const pending = current.filter((subtema) => subtema.status !== "gerado");
  const ordered = [
    ...pending.filter((subtema) => subtema.tipo === "bibliografia"),
    ...pending.filter((subtema) => subtema.tipo !== "bibliografia"),
  ];

  try {
    let subtemas = [...current];
    for (const subtema of ordered) {
      publish(id, { etapa: `A desenvolver: ${subtema.titulo}` });
      subtemas = subtemas.map((item) => item.id === subtema.id ? { ...item, status: "gerando" } : item);
      publish(id, { subtemas });
      const content = await generateSubtemaContent(input, subtema, subtemas.indexOf(subtema), subtemas);
      subtemas = subtemas.map((item) => item.id === subtema.id ? { ...item, conteudo: content, status: "gerado" } : item);
      publish(id, { subtemas });
    }
    publish(id, { status: "completed", etapa: "Geração concluída", subtemas });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro desconhecido na geração";
    publish(id, { status: "failed", etapa: "A geração foi interrompida", error: message });
  }
}

export function startTrabalhoGenerationJob(
  input: TrabalhoGenerationInput,
  subtemas: Subtema[],
) {
  const id = crypto.randomUUID();
  const snapshot: TrabalhoGenerationSnapshot = {
    id,
    status: "running",
    etapa: "A preparar a geração...",
    subtemas,
    updatedAt: Date.now(),
  };
  activeJobs.set(id, { snapshot, listeners: new Set() });
  persist(id, snapshot);
  void runJob(id, input);
  return id;
}

export function resumeTrabalhoGenerationJob(id: string) {
  const snapshot = getOrRestore(id);
  return snapshot?.status === "running" ? snapshot : null;
}
