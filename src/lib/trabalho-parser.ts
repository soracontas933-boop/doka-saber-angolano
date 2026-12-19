import DOMPurify from "dompurify";
import { extractTrabalhoVisuals, renderTrabalhoVisualHTML } from "@/lib/trabalho-visuais";

export interface TrabalhoSection {
  tipo: "indice" | "introducao" | "capitulo" | "conclusao" | "bibliografia";
  titulo: string;
  conteudo: string;
  numero?: number;
  ordemOriginal?: number;
}

/**
 * Parses AI-generated markdown into structured sections for paginated display.
 * Aplica reordenação canónica: índice → introdução → capítulos → conclusão → bibliografia.
 */
export function parseTrabalhoSections(markdown: string): TrabalhoSection[] {
  const sections: TrabalhoSection[] = [];
  const lines = markdown.split("\n");

  let currentSection: TrabalhoSection | null = null;
  let currentLines: string[] = [];
  let ordemCounter = 0;

  const flushSection = () => {
    if (currentSection) {
      currentSection.conteudo = currentLines.join("\n").trim();
      if (currentSection.conteudo || currentSection.tipo === "indice") {
        sections.push(currentSection);
      }
    }
    currentLines = [];
  };

  const sectionPatterns = [
    { regex: /^#{1,2}\s*[ÍI]ndice/i, tipo: "indice" as const },
    { regex: /^#{1,2}\s*Introdu[çc][ãa]o/i, tipo: "introducao" as const },
    { regex: /^#{1,2}\s*Conclus[ãa]o/i, tipo: "conclusao" as const },
    { regex: /^#{1,2}\s*Bibliografia/i, tipo: "bibliografia" as const },
    { regex: /^#{1,2}\s*Refer[êe]ncias/i, tipo: "bibliografia" as const },
    { regex: /^#{1,2}\s*(?:Cap[ií]tulo\s*)?(\d+)[.\s—–-]+(.+)/i, tipo: "capitulo" as const },
    { regex: /^#{1,2}\s+(.+)/i, tipo: "capitulo" as const },
  ];

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip capa-related lines (capa is rendered separately)
    if (/^#{1,2}\s*Capa/i.test(trimmed)) continue;

    let matched = false;
    for (const pattern of sectionPatterns) {
      const match = trimmed.match(pattern.regex);
      if (match) {
        flushSection();
        const titulo = pattern.tipo === "capitulo"
          ? (match[2] || match[1] || trimmed.replace(/^#{1,2}\s*/, "")).trim()
          : pattern.tipo.charAt(0).toUpperCase() + pattern.tipo.slice(1);

        currentSection = {
          tipo: pattern.tipo,
          titulo: titulo.replace(/\*\*/g, ""),
          conteudo: "",
          ordemOriginal: ordemCounter++,
        };
        matched = true;
        break;
      }
    }

    if (!matched) {
      if (!currentSection && trimmed) {
        currentSection = {
          tipo: "introducao",
          titulo: "Introdução",
          conteudo: "",
          ordemOriginal: ordemCounter++,
        };
      }
      currentLines.push(line);
    }
  }

  flushSection();

  // ─── Reordenação canónica ─────────────────────────────────────
  // Ordem oficial: índice → introdução → capítulos (pela ordem original) → conclusão → bibliografia
  const tipoOrder: Record<TrabalhoSection["tipo"], number> = {
    indice: 0,
    introducao: 1,
    capitulo: 2,
    conclusao: 3,
    bibliografia: 4,
  };

  // Deduplicar (manter última ocorrência de cada tipo único exceto capítulos)
  const dedupMap = new Map<string, TrabalhoSection>();
  const capitulos: TrabalhoSection[] = [];
  for (const s of sections) {
    if (s.tipo === "capitulo") {
      capitulos.push(s);
    } else {
      // mantém o mais longo se houver duplicado
      const existing = dedupMap.get(s.tipo);
      if (!existing || s.conteudo.length > existing.conteudo.length) {
        dedupMap.set(s.tipo, s);
      }
    }
  }

  const ordered: TrabalhoSection[] = [];
  if (dedupMap.has("indice")) ordered.push(dedupMap.get("indice")!);
  if (dedupMap.has("introducao")) ordered.push(dedupMap.get("introducao")!);
  // Capítulos: ordenar por número detectado no título, fallback para ordem original
  capitulos.sort((a, b) => {
    const numA = parseInt(a.titulo.match(/^(\d+)/)?.[1] || "", 10);
    const numB = parseInt(b.titulo.match(/^(\d+)/)?.[1] || "", 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return (a.ordemOriginal ?? 0) - (b.ordemOriginal ?? 0);
  });
  ordered.push(...capitulos);
  if (dedupMap.has("conclusao")) ordered.push(dedupMap.get("conclusao")!);
  if (dedupMap.has("bibliografia")) ordered.push(dedupMap.get("bibliografia")!);

  // Atribuir números de página DEPOIS da reordenação
  let pageNum = 4;
  for (const section of ordered) {
    if (section.tipo === "indice") {
      section.numero = 3;
    } else {
      section.numero = pageNum++;
    }
  }

  return ordered;
}

/**
 * Renders markdown content to HTML for display inside A4 pages.
 */
export function renderMarkdownToHTML(content: string): string {
  const extracted = extractTrabalhoVisuals(content);
  // Escape any raw HTML in the AI-generated content first so that markup such as
  // <script> or <img onerror=...> from prompt injection cannot be rendered.
  const escaped = extracted.cleanContent
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const inline = (value: string) => value
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, '<img class="secao-image-inline" src="$2" alt="$1" loading="lazy" />')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  const chunks: string[] = [];
  let paragraphLines: string[] = [];
  let unorderedItems: string[] = [];
  let orderedItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length) {
      chunks.push(`<p class="secao-paragrafo">${inline(paragraphLines.join("<br/>"))}</p>`);
      paragraphLines = [];
    }
  };

  const flushLists = () => {
    if (unorderedItems.length) {
      chunks.push(`<ul class="secao-lista">${unorderedItems.map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`);
      unorderedItems = [];
    }
    if (orderedItems.length) {
      chunks.push(`<ol class="secao-lista-numerada">${orderedItems.map((item) => `<li>${inline(item)}</li>`).join("")}</ol>`);
      orderedItems = [];
    }
  };

  for (const rawLine of escaped.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushLists();
      continue;
    }

    const visual = line.match(/^@@TRABALHO_VISUAL_(\d+)@@$/);
    if (visual) {
      flushParagraph();
      flushLists();
      const visualData = extracted.visuals[Number(visual[1])];
      if (visualData) chunks.push(renderTrabalhoVisualHTML(visualData, Number(visual[1]) + 1));
      continue;
    }

    const image = line.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (image) {
      flushParagraph();
      flushLists();
      chunks.push(`<figure class="secao-ilustracao"><img src="${image[2]}" alt="${image[1]}" loading="lazy" /><figcaption>${image[1]}</figcaption></figure>`);
      continue;
    }

    const illustrationNote = line.match(/^\[ILUSTRAÇÃO:\s*(.+)\]$/i);
    if (illustrationNote) {
      flushParagraph();
      flushLists();
      chunks.push(`<aside class="secao-ilustracao-pendente"><span class="secao-ilustracao-pendente-icon" aria-hidden="true">＋</span><div><strong>Ilustração recomendada</strong><span>${inline(illustrationNote[1])}</span><small>Escolha uma imagem de referência no selector Wikimedia deste capítulo.</small></div></aside>`);
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushLists();
      const level = heading[1].length;
      const tag = `h${level}`;
      const className = level === 1 ? "secao-titulo-principal" : level === 2 ? "secao-titulo" : level === 3 ? "secao-subtitulo" : "secao-subtitulo-4";
      chunks.push(`<${tag} class="${className}">${inline(heading[2])}</${tag}>`);
      continue;
    }

    const flashcard = line.match(/^[-*]\s+\*\*([^*]+)\*\*:\s*(.+)$/);
    if (flashcard) {
      flushParagraph();
      flushLists();
      chunks.push(`<article class="secao-flashcard"><div class="secao-flashcard-term">${inline(flashcard[1])}</div><div class="secao-flashcard-text">${inline(flashcard[2])}</div></article>`);
      continue;
    }

    const definition = line.match(/^\*\*([^*]+)\*\*:\s*(.+)$/);
    if (definition) {
      flushParagraph();
      flushLists();
      chunks.push(`<div class="secao-definicao"><strong class="secao-definicao-term">${inline(definition[1])}</strong><span class="secao-definicao-text">${inline(definition[2])}</span></div>`);
      continue;
    }

    const quote = line.match(/^&gt;\s?(.+)$/);
    if (quote) {
      flushParagraph();
      flushLists();
      chunks.push(`<aside class="secao-nota">${inline(quote[1])}</aside>`);
      continue;
    }

    const unordered = line.match(/^[-*•]\s+(.+)$/);
    if (unordered) {
      flushParagraph();
      if (orderedItems.length) {
        chunks.push(`<ol class="secao-lista-numerada">${orderedItems.map((item) => `<li>${inline(item)}</li>`).join("")}</ol>`);
        orderedItems = [];
      }
      unorderedItems.push(unordered[1]);
      continue;
    }

    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    if (ordered) {
      flushParagraph();
      if (unorderedItems.length) {
        chunks.push(`<ul class="secao-lista">${unorderedItems.map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`);
        unorderedItems = [];
      }
      orderedItems.push(ordered[1]);
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  flushLists();

  let html = chunks.join("");

  // Wrap inline academic citations in styled span
  html = html.replace(
    /\(([A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ][a-záàâãéèêíïóôõöúçñ]+(?:\s*(?:&|e)\s*[A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ][a-záàâãéèêíïóôõöúçñ]+)*(?:\s+et\s+al\.?)?,\s*\d{4}(?:,\s*p+\.\s*\d+(?:-\d+)?)?)\)/g,
    '<span class="citacao-inline">($1)</span>'
  );

  return html;
}
