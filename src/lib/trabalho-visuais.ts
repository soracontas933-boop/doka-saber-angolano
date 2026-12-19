export type TrabalhoVisual =
  | {
      tipo: "processo";
      titulo: string;
      etapas: Array<{ numero?: number; titulo: string; descricao: string }>;
      fonte?: string;
    }
  | {
      tipo: "linha-do-tempo";
      titulo: string;
      eventos: Array<{ data: string; titulo: string; descricao: string }>;
      fonte?: string;
    }
  | {
      tipo: "comparacao";
      titulo: string;
      criterios: string[];
      itens: Array<{ nome: string; valores: string[] }>;
      fonte?: string;
    };

const VISUAL_PATTERN = /<VISUAL_JSON>\s*([\s\S]*?)\s*<\/VISUAL_JSON>/gi;

function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function isVisual(value: unknown): value is TrabalhoVisual {
  if (!value || typeof value !== "object") return false;
  const visual = value as Record<string, unknown>;
  const tipo = visual.tipo;
  if (typeof visual.titulo !== "string") return false;

  if (tipo === "processo") {
    return Array.isArray(visual.etapas) && visual.etapas.length >= 2 && visual.etapas.length <= 8 &&
      visual.etapas.every((item) => {
        const etapa = item as Record<string, unknown>;
        return typeof etapa.titulo === "string" && typeof etapa.descricao === "string";
      });
  }
  if (tipo === "linha-do-tempo") {
    return Array.isArray(visual.eventos) && visual.eventos.length >= 2 && visual.eventos.length <= 10 &&
      visual.eventos.every((item) => {
        const evento = item as Record<string, unknown>;
        return typeof evento.data === "string" && typeof evento.titulo === "string" && typeof evento.descricao === "string";
      });
  }
  if (tipo === "comparacao") {
    return Array.isArray(visual.criterios) && visual.criterios.length >= 2 && visual.criterios.length <= 8 &&
      Array.isArray(visual.itens) && visual.itens.length >= 2 && visual.itens.length <= 4 &&
      visual.itens.every((item) => {
        const comparado = item as Record<string, unknown>;
        return typeof comparado.nome === "string" && Array.isArray(comparado.valores) && comparado.valores.length === visual.criterios.length;
      });
  }
  return false;
}

function normaliseVisual(value: TrabalhoVisual): TrabalhoVisual {
  if (value.tipo === "processo") {
    return {
      ...value,
      titulo: text(value.titulo, "Processo"),
      etapas: value.etapas.map((item, index) => ({
        numero: item.numero || index + 1,
        titulo: text(item.titulo, `Etapa ${index + 1}`),
        descricao: text(item.descricao),
      })),
      fonte: text(value.fonte),
    };
  }
  if (value.tipo === "linha-do-tempo") {
    return {
      ...value,
      titulo: text(value.titulo, "Linha do tempo"),
      eventos: value.eventos.map((item) => ({ data: text(item.data), titulo: text(item.titulo), descricao: text(item.descricao) })),
      fonte: text(value.fonte),
    };
  }
  return {
    ...value,
    titulo: text(value.titulo, "Quadro comparativo"),
    criterios: value.criterios.map((item) => text(item)),
    itens: value.itens.map((item) => ({ nome: text(item.nome), valores: item.valores.map((value) => text(value)) })),
    fonte: text(value.fonte),
  };
}

export function extractTrabalhoVisuals(content: string) {
  const visuals: TrabalhoVisual[] = [];
  let index = 0;
  const cleanContent = content.replace(VISUAL_PATTERN, (_match, rawJson: string) => {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (isVisual(parsed)) {
        visuals.push(normaliseVisual(parsed));
        return `\n@@TRABALHO_VISUAL_${index++}@@\n`;
      }
    } catch {
      // Conteúdo inválido é removido sem interromper a geração do trabalho.
    }
    return "";
  });
  return { cleanContent, visuals };
}

function escape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;");
}

export function renderTrabalhoVisualHTML(visual: TrabalhoVisual, index: number) {
  const source = visual.fonte ? `<small class="trabalho-diagrama-fonte">${escape(visual.fonte)}</small>` : "";
  if (visual.tipo === "processo") {
    return `<figure class="trabalho-diagrama trabalho-diagrama-processo"><figcaption>Figura ${index}: ${escape(visual.titulo)}</figcaption><div class="trabalho-processo-etapas">${visual.etapas.map((item, step) => `<div class="trabalho-processo-etapa"><span class="trabalho-processo-numero">${item.numero || step + 1}</span><strong>${escape(item.titulo)}</strong><p>${escape(item.descricao)}</p></div>${step < visual.etapas.length - 1 ? '<span class="trabalho-processo-seta" aria-hidden="true">→</span>' : ""}`).join("")}</div>${source}</figure>`;
  }
  if (visual.tipo === "linha-do-tempo") {
    return `<figure class="trabalho-diagrama trabalho-diagrama-tempo"><figcaption>Figura ${index}: ${escape(visual.titulo)}</figcaption><div class="trabalho-tempo-eventos">${visual.eventos.map((item) => `<div class="trabalho-tempo-evento"><span class="trabalho-tempo-data">${escape(item.data)}</span><div><strong>${escape(item.titulo)}</strong><p>${escape(item.descricao)}</p></div></div>`).join("")}</div>${source}</figure>`;
  }
  return `<figure class="trabalho-diagrama trabalho-diagrama-comparacao"><figcaption>Figura ${index}: ${escape(visual.titulo)}</figcaption><table><thead><tr><th>Critério</th>${visual.itens.map((item) => `<th>${escape(item.nome)}</th>`).join("")}</tr></thead><tbody>${visual.criterios.map((criterio, row) => `<tr><th>${escape(criterio)}</th>${visual.itens.map((item) => `<td>${escape(item.valores[row] || "—")}</td>`).join("")}</tr>`).join("")}</tbody></table>${source}</figure>`;
}
