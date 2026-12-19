import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, BorderStyle, PageBreak, ImageRun } from "docx";
import { saveAs } from "file-saver";
import { showExportOverlay, hideExportOverlay } from "@/components/ExportOverlay";
import { escapeHtml, exportHtmlToPdf } from "@/lib/pdf-export-helper";
import { parseTrabalhoSections } from "@/lib/trabalho-parser";
import { extractTrabalhoVisuals, type TrabalhoVisual } from "@/lib/trabalho-visuais";

export interface CoverPageData {
  nomeEscola?: string;
  tipoTrabalho: string;
  tema: string;
  nomeAluno?: string;
  numero?: string;
  sala?: string;
  turma?: string;
  curso?: string;
  disciplina?: string;
  nomeDocente?: string;
  localidade?: string;
  anoLectivo?: string;
  classe?: string;
  nomesIntegrantes?: string[];
  modalidade?: "individual" | "grupo";
}

const ANGOLA_COAT_OF_ARMS_URL = "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/Coat_of_arms_of_Angola.svg/200px-Coat_of_arms_of_Angola.svg.png";

const EMPTY_CONTENT_MESSAGE = "Sem conteúdo suficiente para exportar.";

interface DocxImageAsset {
  data: ArrayBuffer;
  type: "png" | "jpg" | "gif" | "bmp";
}

async function fetchImageAsBuffer(url: string): Promise<DocxImageAsset | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type")?.toLowerCase() || "";
    const type = contentType.includes("jpeg") || contentType.includes("jpg")
      ? "jpg"
      : contentType.includes("gif")
      ? "gif"
      : contentType.includes("bmp")
      ? "bmp"
      : "png";
    return { data: await response.arrayBuffer(), type };
  } catch {
    return null;
  }
}

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function sanitizeTextForDocx(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\u00A0/g, " ");
}

function stripHtmlTags(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|h1|h2|h3|h4|h5|h6)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
}

function normalizeExportText(content: string): string {
  const stripped = stripHtmlTags(content || "");
  return sanitizeTextForDocx(decodeBasicHtmlEntities(stripped))
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function applyInlineBold(value: string): string {
  return escapeHtml(value).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function toSafeDocx(value?: string): string {
  return sanitizeTextForDocx((value || "").trim());
}

function createCoverPageParagraphs(data: CoverPageData, coatOfArmsBuffer: DocxImageAsset | null): Paragraph[] {
  const paragraphs: Paragraph[] = [];

  if (coatOfArmsBuffer) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 100 },
        children: [
          new ImageRun({
            data: coatOfArmsBuffer.data,
            transformation: { width: 80, height: 80 },
            type: coatOfArmsBuffer.type,
          }),
        ],
      })
    );
  }

  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [new TextRun({ text: "República de Angola", size: 22, font: "Times New Roman" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [new TextRun({ text: "Ministério da Educação", size: 22, font: "Times New Roman" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
      children: [new TextRun({ text: toSafeDocx(data.nomeEscola) || "Instituto de Ensino", size: 22, font: "Times New Roman" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 200 },
      border: {
        top: { style: BorderStyle.SINGLE, size: 6, space: 10, color: "000000" },
        bottom: { style: BorderStyle.SINGLE, size: 6, space: 10, color: "000000" },
        left: { style: BorderStyle.SINGLE, size: 6, space: 10, color: "000000" },
        right: { style: BorderStyle.SINGLE, size: 6, space: 10, color: "000000" },
      },
      children: [new TextRun({ text: toSafeDocx(data.tipoTrabalho).toUpperCase(), bold: true, size: 48, font: "Times New Roman" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 80 },
      children: [new TextRun({ text: "TEMA:", size: 24, font: "Times New Roman" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
      children: [new TextRun({ text: toSafeDocx(data.tema).toUpperCase(), size: 24, font: "Times New Roman" })],
    }),
    new Paragraph({ spacing: { after: 200 }, children: [] })
  );

  const addInfoLine = (label: string, value: string) => {
    paragraphs.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({ text: `${label}: `, bold: true, size: 22, font: "Times New Roman" }),
          new TextRun({ text: toSafeDocx(value), size: 22, font: "Times New Roman" }),
        ],
      })
    );
  };

  if (data.modalidade === "grupo" && data.nomesIntegrantes && data.nomesIntegrantes.length > 0) {
    paragraphs.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [new TextRun({ text: "Integrantes:", bold: true, size: 22, font: "Times New Roman" })],
      })
    );

    data.nomesIntegrantes.filter(Boolean).forEach((nome, i) => {
      paragraphs.push(
        new Paragraph({
          spacing: { after: 40 },
          indent: { left: 360 },
          children: [new TextRun({ text: `${i + 1}. ${toSafeDocx(nome)}`, size: 22, font: "Times New Roman" })],
        })
      );
    });
  } else if (data.nomeAluno) {
    addInfoLine("Nome", data.nomeAluno);
  }

  if (data.numero) addInfoLine("Nº", data.numero);
  if (data.sala) addInfoLine("Sala", data.sala);
  if (data.turma) addInfoLine("Turma", data.turma);
  if (data.curso) addInfoLine("Curso", data.curso);
  if (data.disciplina) addInfoLine("Disciplina", data.disciplina);
  if (data.classe) addInfoLine("Classe", data.classe);

  paragraphs.push(new Paragraph({ spacing: { after: 200 }, children: [] }));

  if (data.nomeDocente) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 100, after: 40 },
        children: [new TextRun({ text: "ORIENTADOR", bold: true, size: 22, font: "Times New Roman", underline: {} })],
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 200 },
        children: [new TextRun({ text: toSafeDocx(data.nomeDocente), size: 22, font: "Times New Roman" })],
      })
    );
  }

  paragraphs.push(
    new Paragraph({ spacing: { after: 400 }, children: [] }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200 },
      children: [
        new TextRun({
          text: `${toSafeDocx(data.nomeEscola) || "Instituto de Ensino"}, ${toSafeDocx(data.localidade) || "Luanda - Angola"}, ${toSafeDocx(data.anoLectivo) || "2025/2026"}`,
          size: 20,
          font: "Times New Roman",
        }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] })
  );

  return paragraphs;
}

function createTitlePageParagraphs(data: CoverPageData): Paragraph[] {
  const font = "Times New Roman";
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 300, after: 40 }, children: [new TextRun({ text: "República de Angola", size: 22, font })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [new TextRun({ text: "Ministério da Educação", size: 22, font })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 900 }, children: [new TextRun({ text: toSafeDocx(data.nomeEscola), size: 22, font })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 300, after: 200 }, children: [new TextRun({ text: toSafeDocx(data.tipoTrabalho).toUpperCase(), bold: true, size: 34, font })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 900 }, children: [new TextRun({ text: toSafeDocx(data.tema).toUpperCase(), size: 26, font })] }),
    new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 300, after: 300 }, indent: { left: 2200 }, children: [new TextRun({ text: `Trabalho de pesquisa apresentado à disciplina de ${toSafeDocx(data.disciplina) || "________________"} como requisito parcial para obtenção de nota, sob orientação do(a) Prof.(a) ${toSafeDocx(data.nomeDocente) || "________________"}.`, size: 22, font })] }),
    new Paragraph({ spacing: { before: 400 }, children: [new TextRun({ text: `${data.modalidade === "grupo" ? "Integrantes" : "Nome"}: ${data.modalidade === "grupo" ? (data.nomesIntegrantes || []).filter(Boolean).join("; ") : toSafeDocx(data.nomeAluno)}`, size: 22, font })] }),
    new Paragraph({ children: [new TextRun({ text: `Classe: ${toSafeDocx(data.classe)}   Turma: ${toSafeDocx(data.turma)}   Curso: ${toSafeDocx(data.curso)}`, size: 22, font })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 900 }, children: [new TextRun({ text: `${toSafeDocx(data.localidade) || "Luanda - Angola"}, ${toSafeDocx(data.anoLectivo)}`, size: 20, font })] }),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

function stripMarkdownInline(value: string): string {
  return sanitizeTextForDocx(value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .trim());
}

function visualToDocxParagraphs(visual: TrabalhoVisual, index: number): Paragraph[] {
  const font = "Times New Roman";
  const paragraphs: Paragraph[] = [new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 180, after: 100 },
    children: [new TextRun({ text: `Figura ${index}: ${visual.titulo}`, bold: true, color: "1D4ED8", size: 22, font })],
  })];

  if (visual.tipo === "processo") {
    visual.etapas.forEach((item, step) => paragraphs.push(new Paragraph({
      shading: { fill: "EFF6FF" },
      indent: { left: 240, right: 240 },
      children: [new TextRun({ text: `${item.numero || step + 1}. ${item.titulo}: `, bold: true, color: "1D4ED8", size: 21, font }), new TextRun({ text: item.descricao, size: 21, font })],
    })));
  } else if (visual.tipo === "linha-do-tempo") {
    visual.eventos.forEach((item) => paragraphs.push(new Paragraph({
      indent: { left: 240 },
      children: [new TextRun({ text: `${item.data} — ${item.titulo}: `, bold: true, color: "1D4ED8", size: 21, font }), new TextRun({ text: item.descricao, size: 21, font })],
    })));
  } else {
    paragraphs.push(new Paragraph({ children: [new TextRun({ text: `Critérios: ${visual.criterios.join(" | ")}`, bold: true, size: 20, font })] }));
    visual.itens.forEach((item) => paragraphs.push(new Paragraph({
      shading: { fill: "EFF6FF" },
      indent: { left: 240, right: 240 },
      children: [new TextRun({ text: `${item.nome}: `, bold: true, color: "1D4ED8", size: 21, font }), new TextRun({ text: item.valores.join(" | "), size: 21, font })],
    })));
  }

  if (visual.fonte) paragraphs.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: visual.fonte, italics: true, color: "64748B", size: 18, font })] }));
  return paragraphs;
}

async function parseMarkdownToParagraphs(markdown: string): Promise<Paragraph[]> {
  const extracted = extractTrabalhoVisuals(markdown);
  const lines = normalizeExportText(extracted.cleanContent).split("\n");
  const paragraphs: Paragraph[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      paragraphs.push(new Paragraph({ text: "" }));
      continue;
    }

    const visualMatch = trimmed.match(/^@@TRABALHO_VISUAL_(\d+)@@$/);
    if (visualMatch) {
      const visual = extracted.visuals[Number(visualMatch[1])];
      if (visual) paragraphs.push(...visualToDocxParagraphs(visual, Number(visualMatch[1]) + 1));
      continue;
    }

    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (imageMatch) {
      const image = await fetchImageAsBuffer(imageMatch[2]);
      if (image) {
        paragraphs.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 80 },
          children: [new ImageRun({
            data: image.data,
            transformation: { width: 430, height: 285 },
            type: image.type,
          })],
        }));
      } else {
        paragraphs.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({
            text: `[Imagem não incorporada: ${stripMarkdownInline(imageMatch[1])}]`,
            italics: true,
            size: 20,
            font: "Times New Roman",
          })],
        }));
      }
      continue;
    }

    const illustrationNote = trimmed.match(/^\[ILUSTRAÇÃO:\s*(.+)\]$/i);
    if (illustrationNote) {
      paragraphs.push(new Paragraph({
        shading: { fill: "EFF6FF" },
        indent: { left: 240, right: 240 },
        children: [
          new TextRun({ text: "Ilustração recomendada: ", bold: true, color: "1D4ED8", size: 21, font: "Times New Roman" }),
          new TextRun({ text: stripMarkdownInline(illustrationNote[1]), italics: true, color: "334155", size: 21, font: "Times New Roman" }),
        ],
      }));
      continue;
    }

    if (trimmed.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [new TextRun({ text: stripMarkdownInline(trimmed.replace(/^###\s*/, "")), bold: true, size: 24, font: "Times New Roman" })],
          spacing: { before: 240, after: 120 },
        })
      );
      continue;
    }

    if (trimmed.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [new TextRun({ text: stripMarkdownInline(trimmed.replace(/^##\s*/, "")), bold: true, size: 28, font: "Times New Roman" })],
          spacing: { before: 360, after: 120 },
        })
      );
      continue;
    }

    if (trimmed.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: stripMarkdownInline(trimmed.replace(/^#\s*/, "")), bold: true, size: 32, font: "Times New Roman" })],
          spacing: { before: 480, after: 200 },
        })
      );
      continue;
    }

    const flashcard = trimmed.match(/^[-*]\s+\*\*([^*]+)\*\*:\s*(.+)$/);
    if (flashcard) {
      paragraphs.push(new Paragraph({
        shading: { fill: "EFF6FF" },
        indent: { left: 240, right: 240 },
        children: [
          new TextRun({ text: `${stripMarkdownInline(flashcard[1])}: `, bold: true, color: "1D4ED8", size: 22, font: "Times New Roman" }),
          new TextRun({ text: stripMarkdownInline(flashcard[2]), size: 22, font: "Times New Roman" }),
        ],
      }));
      continue;
    }

    const definition = trimmed.match(/^\*\*([^*]+)\*\*:\s*(.+)$/);
    if (definition) {
      paragraphs.push(new Paragraph({
        shading: { fill: "F0F7FF" },
        indent: { left: 240, right: 240 },
        children: [
          new TextRun({ text: `${stripMarkdownInline(definition[1])}: `, bold: true, color: "1D4ED8", size: 22, font: "Times New Roman" }),
          new TextRun({ text: stripMarkdownInline(definition[2]), size: 22, font: "Times New Roman" }),
        ],
      }));
      continue;
    }

    if (trimmed.startsWith("**") && trimmed.endsWith("**")) {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: stripMarkdownInline(trimmed), bold: true, size: 26, font: "Times New Roman" })],
          spacing: { before: 360, after: 120 },
          alignment: trimmed.replace(/\*\*/g, "").length < 40 ? AlignmentType.CENTER : AlignmentType.LEFT,
        })
      );
      continue;
    }

    const numbered = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (numbered) {
      paragraphs.push(new Paragraph({
        indent: { left: 720, hanging: 240 },
        children: [
          new TextRun({ text: `${numbered[1]}. `, bold: true, color: "1D4ED8", size: 22, font: "Times New Roman" }),
          new TextRun({ text: stripMarkdownInline(numbered[2]), size: 22, font: "Times New Roman" }),
        ],
        spacing: { before: 60, after: 60 },
      }));
      continue;
    }

    if (trimmed.startsWith("* ") || trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
      const content = stripMarkdownInline(trimmed.replace(/^[*\-•]\s*/, ""));
      const runs: TextRun[] = [];
      const parts = content.split(/(\*\*[^*]+\*\*)/g);

      for (const part of parts) {
        if (!part) continue;
        if (part.startsWith("**") && part.endsWith("**")) {
          runs.push(new TextRun({ text: stripMarkdownInline(part), bold: true, size: 22, font: "Times New Roman" }));
        } else {
          runs.push(new TextRun({ text: stripMarkdownInline(part), size: 22, font: "Times New Roman" }));
        }
      }

      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: "• ", size: 22, font: "Times New Roman" }), ...runs],
          spacing: { before: 60, after: 60 },
          indent: { left: 720 },
        })
      );
      continue;
    }

    const runs: TextRun[] = [];
    const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith("**") && part.endsWith("**")) {
        runs.push(new TextRun({ text: stripMarkdownInline(part), bold: true, size: 22, font: "Times New Roman" }));
      } else {
        runs.push(new TextRun({ text: stripMarkdownInline(part), size: 22, font: "Times New Roman" }));
      }
    }

    paragraphs.push(
      new Paragraph({
        children: runs,
        spacing: { before: 60, after: 60 },
        alignment: AlignmentType.JUSTIFIED,
      })
    );
  }

  return paragraphs;
}

export async function exportToWord(content: string, filename: string, coverData?: CoverPageData) {
  showExportOverlay("A gerar ficheiro Word...");

  try {
    const normalizedContent = normalizeExportText(content);
    if (!normalizedContent) {
      const { toast } = await import("sonner");
      toast.error(EMPTY_CONTENT_MESSAGE);
      return;
    }

    const coatOfArmsBuffer = await fetchImageAsBuffer(ANGOLA_COAT_OF_ARMS_URL);
    const coverParagraphs = coverData ? createCoverPageParagraphs(coverData, coatOfArmsBuffer) : [];
    const titlePageParagraphs = coverData ? createTitlePageParagraphs(coverData) : [];
    const contentParagraphs = await parseMarkdownToParagraphs(normalizedContent);

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              margin: { top: 1701, bottom: 1134, left: 1701, right: 1134 },
              borders: coverData
                ? {
                    pageBorderTop: { style: BorderStyle.DOUBLE, size: 6, space: 24, color: "000080" },
                    pageBorderBottom: { style: BorderStyle.DOUBLE, size: 6, space: 24, color: "000080" },
                    pageBorderLeft: { style: BorderStyle.DOUBLE, size: 6, space: 24, color: "000080" },
                    pageBorderRight: { style: BorderStyle.DOUBLE, size: 6, space: 24, color: "000080" },
                  }
                : undefined,
            },
          },
          children: [...coverParagraphs, ...titlePageParagraphs, ...contentParagraphs],
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, `${filename}.docx`);
  } finally {
    hideExportOverlay();
  }
}

function generateCoverPageHTML(data: CoverPageData): string {
  const e = escapeHtml;

  const studentsHTML =
    data.modalidade === "grupo" && data.nomesIntegrantes
      ? `<p style="margin:4px 0"><strong>Integrantes:</strong></p>${data.nomesIntegrantes
          .filter(Boolean)
          .map((n, i) => `<p style="margin:2px 0 2px 20px">${i + 1}. ${e(n)}</p>`)
          .join("")}`
      : data.nomeAluno
      ? `<p style="margin:4px 0"><strong>Nome:</strong> ${e(data.nomeAluno)}</p>`
      : "";

  return `
    <div data-pdf-section style="font-family: 'Times New Roman', serif; width: 100%; min-height: 1050px; border: 3px double #000080; padding: 40px 50px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; position: relative; page-break-after: always; break-inside: avoid;">
      <div style="text-align: center; margin-bottom: 30px;">
        <img src="${ANGOLA_COAT_OF_ARMS_URL}" style="width: 70px; height: 70px; margin-bottom: 8px;" crossorigin="anonymous" />
        <p style="margin: 4px 0; font-size: 13pt;">República de Angola</p>
        <p style="margin: 4px 0; font-size: 13pt;">Ministério da Educação</p>
        <p style="margin: 4px 0; font-size: 13pt;">${e(data.nomeEscola || "Instituto de Ensino")}</p>
      </div>

      <div style="border: 2px solid #000; padding: 30px 40px; margin: 20px 0; text-align: center; width: 85%;">
        <h1 style="font-size: 28pt; font-weight: bold; margin: 0; letter-spacing: 2px;">${e(data.tipoTrabalho.toUpperCase())}</h1>
      </div>

      <div style="text-align: center; margin: 15px 0 30px;">
        <p style="margin: 6px 0; font-size: 13pt;">TEMA:</p>
        <p style="margin: 6px 0; font-size: 13pt; font-weight: 500;">${e(data.tema.toUpperCase())}</p>
      </div>

      <div style="width: 100%; text-align: left; margin-top: auto; font-size: 11pt; line-height: 1.8;">
        ${studentsHTML}
        ${data.numero ? `<p style="margin:4px 0"><strong>Nº:</strong> ${e(data.numero)}</p>` : ""}
        ${data.sala ? `<p style="margin:4px 0"><strong>Sala:</strong> ${e(data.sala)}</p>` : ""}
        ${data.turma ? `<p style="margin:4px 0"><strong>Turma:</strong> ${e(data.turma)}</p>` : ""}
        ${data.curso ? `<p style="margin:4px 0"><strong>Curso:</strong> ${e(data.curso)}</p>` : ""}
        ${data.disciplina ? `<p style="margin:4px 0"><strong>Disciplina:</strong> ${e(data.disciplina)}</p>` : ""}
        ${data.classe ? `<p style="margin:4px 0"><strong>Classe:</strong> ${e(data.classe)}</p>` : ""}
      </div>

      ${
        data.nomeDocente
          ? `
        <div style="width: 100%; text-align: right; margin-top: 20px; font-size: 11pt;">
          <p style="margin:4px 0"><strong><u>ORIENTADOR</u></strong></p>
          <p style="margin:4px 0">${e(data.nomeDocente)}</p>
        </div>
      `
          : ""
      }

      <div style="text-align: center; margin-top: auto; padding-top: 30px; font-size: 10pt; color: #333;">
        <p>${e(data.nomeEscola || "Instituto de Ensino")}, ${e(data.localidade || "Luanda - Angola")}, ${e(data.anoLectivo || "2025/2026")}</p>
      </div>
    </div>
  `;
}

async function imageToDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve((reader.result as string) || null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function visualToPdfHtml(visual: TrabalhoVisual, index: number): string {
  const title = `<div style="font-weight:700;color:#1e3a8a;text-align:center;margin-bottom:10px;">Figura ${index}: ${escapeHtml(visual.titulo)}</div>`;
  const source = visual.fonte ? `<small style="display:block;margin-top:8px;color:#64748b;font-style:italic;text-align:center;">${escapeHtml(visual.fonte)}</small>` : "";
  if (visual.tipo === "processo") {
    const steps = visual.etapas.map((item, step) => `<div style="display:inline-block;vertical-align:top;width:${Math.floor(92 / visual.etapas.length)}%;margin:0 1%;padding:8px;box-sizing:border-box;border:1px solid #bfdbfe;border-radius:7px;text-align:left;"><strong style="color:#1d4ed8;">${item.numero || step + 1}. ${escapeHtml(item.titulo)}</strong><div style="font-size:9pt;margin-top:4px;">${escapeHtml(item.descricao)}</div></div>`).join("");
    return `<figure data-pdf-section style="margin:18px 0;padding:12px;border:1px solid #bfdbfe;border-radius:9px;background:#f8fbff;break-inside:avoid;">${title}<div>${steps}</div>${source}</figure>`;
  }
  if (visual.tipo === "linha-do-tempo") {
    const events = visual.eventos.map((item) => `<div style="margin:5px 0;padding:6px;border-left:3px solid #2563eb;"><strong style="color:#1d4ed8;">${escapeHtml(item.data)} — ${escapeHtml(item.titulo)}</strong><div style="font-size:9pt;">${escapeHtml(item.descricao)}</div></div>`).join("");
    return `<figure data-pdf-section style="margin:18px 0;padding:12px;border:1px solid #bfdbfe;border-radius:9px;background:#f8fbff;break-inside:avoid;">${title}${events}${source}</figure>`;
  }
  const header = `<tr><th>Critério</th>${visual.itens.map((item) => `<th>${escapeHtml(item.nome)}</th>`).join("")}</tr>`;
  const rows = visual.criterios.map((criterion, row) => `<tr><th>${escapeHtml(criterion)}</th>${visual.itens.map((item) => `<td>${escapeHtml(item.valores[row] || "—")}</td>`).join("")}</tr>`).join("");
  return `<figure data-pdf-section style="margin:18px 0;padding:12px;border:1px solid #bfdbfe;border-radius:9px;background:#f8fbff;break-inside:avoid;">${title}<table style="width:100%;border-collapse:collapse;font-size:9pt;"><thead>${header}</thead><tbody>${rows}</tbody></table>${source}</figure>`;
}

function buildPdfBodyHtml(content: string): string {
  const extracted = extractTrabalhoVisuals(content);
  const lines = normalizeExportText(extracted.cleanContent).split("\n");
  const chunks: string[] = [];
  let listOpen = false;

  const closeList = () => {
    if (listOpen) {
      chunks.push("</ul>");
      listOpen = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      closeList();
      chunks.push('<div style="height:8px"></div>');
      continue;
    }

    const visualMatch = line.match(/^@@TRABALHO_VISUAL_(\d+)@@$/);
    if (visualMatch) {
      closeList();
      const visual = extracted.visuals[Number(visualMatch[1])];
      if (visual) chunks.push(visualToPdfHtml(visual, Number(visualMatch[1]) + 1));
      continue;
    }

    const imageMatch = line.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (imageMatch) {
      closeList();
      chunks.push(`<figure data-pdf-section style="margin:18px auto 22px;text-align:center;break-inside:avoid;"><img src="${escapeHtml(imageMatch[2])}" alt="${escapeHtml(imageMatch[1])}" crossorigin="anonymous" style="display:block;max-width:92%;max-height:105mm;margin:0 auto;object-fit:contain;"/><figcaption style="margin-top:6px;font-size:10pt;font-style:italic;">${escapeHtml(imageMatch[1])}</figcaption></figure>`);
      continue;
    }

    const illustrationNote = line.match(/^\[ILUSTRAÇÃO:\s*(.+)\]$/i);
    if (illustrationNote) {
      closeList();
      chunks.push(`<aside data-pdf-section style="margin:14px 0;padding:11px 15px;border:1px dashed #93c5fd;border-radius:8px;background:#f8fbff;color:#1e3a8a;break-inside:avoid;"><strong>Ilustração recomendada:</strong> ${escapeHtml(illustrationNote[1])}</aside>`);
      continue;
    }

    if (line.startsWith("### ")) {
      closeList();
      chunks.push(`<h3 data-pdf-section style="font-size:14pt;margin:14px 0 8px;break-inside:avoid;">${applyInlineBold(line.replace(/^###\s*/, ""))}</h3>`);
      continue;
    }

    if (line.startsWith("## ")) {
      closeList();
      chunks.push(`<h2 data-pdf-section style="font-size:16pt;margin:18px 0 10px;break-inside:avoid;">${applyInlineBold(line.replace(/^##\s*/, ""))}</h2>`);
      continue;
    }

    if (line.startsWith("# ")) {
      closeList();
      chunks.push(`<h1 data-pdf-section style="font-size:18pt;margin:24px 0 12px;text-align:center;break-inside:avoid;">${applyInlineBold(line.replace(/^#\s*/, ""))}</h1>`);
      continue;
    }

    if (/^[-*•]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      const item = line.replace(/^[-*•]\s+/, "").replace(/^\d+[.)]\s+/, "");
      if (!listOpen) {
        chunks.push('<ul style="margin:0 0 10px 22px;padding:0;">');
        listOpen = true;
      }
      chunks.push(`<li data-pdf-section style="margin:0 0 5px;break-inside:avoid;">${applyInlineBold(item)}</li>`);
      continue;
    }

    closeList();
    chunks.push(`<p data-pdf-section style="margin:0 0 10px;text-align:justify;break-inside:avoid;">${applyInlineBold(line)}</p>`);
  }

  closeList();

  if (chunks.length === 0) {
    return `<p>${escapeHtml(EMPTY_CONTENT_MESSAGE)}</p>`;
  }

  return chunks.join("");
}

export async function exportToPDF(content: string, filename: string, coverData?: CoverPageData) {
  const normalizedContent = normalizeExportText(content);
  if (!normalizedContent) {
    const { toast } = await import("sonner");
    toast.error(EMPTY_CONTENT_MESSAGE);
    return;
  }

  try {
    let coverHtml = "";
    let titlePageHtml = "";
    if (coverData) {
      let cover = generateCoverPageHTML(coverData);
      const coatDataUrl = await imageToDataUrl(ANGOLA_COAT_OF_ARMS_URL);

      if (coatDataUrl) {
        cover = cover.replace(ANGOLA_COAT_OF_ARMS_URL, coatDataUrl);
      } else {
        cover = cover.replace(/<img[^>]*>/g, "");
      }

      coverHtml = cover;
      titlePageHtml = `<div data-pdf-section style="min-height:1050px;padding:70px 55px;font-family:'Times New Roman',serif;background:#fff;page-break-after:always;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;"><div style="text-align:center;margin-bottom:120px;"><p style="margin:4px;font-size:13pt;">República de Angola</p><p style="margin:4px;font-size:13pt;">Ministério da Educação</p><p style="margin:4px;font-size:13pt;">${escapeHtml(coverData.nomeEscola || "")}</p></div><h1 style="font-size:24pt;text-align:center;margin:0 0 18px;">${escapeHtml(coverData.tipoTrabalho.toUpperCase())}</h1><h2 style="font-size:16pt;text-align:center;font-weight:normal;margin:0 0 110px;">${escapeHtml(coverData.tema.toUpperCase())}</h2><p style="width:70%;align-self:flex-end;border-left:3px solid #1d4ed8;padding:14px 18px;font-size:12pt;line-height:1.6;text-align:justify;">Trabalho de pesquisa apresentado à disciplina de <strong>${escapeHtml(coverData.disciplina || "________________")}</strong> como requisito parcial para obtenção de nota, sob orientação do(a) Prof.(a) <strong>${escapeHtml(coverData.nomeDocente || "________________")}</strong>.</p><p style="margin-top:auto;font-size:10pt;">${escapeHtml(coverData.localidade || "Luanda - Angola")}, ${escapeHtml(coverData.anoLectivo || "")}</p></div>`;
    }

    const sections = parseTrabalhoSections(content);
    const bodyHtml = sections.length
      ? sections.map((section) => `
        <div data-pdf-section style="min-height:1050px;padding:40px 50px;font-family:'Times New Roman',serif;font-size:12pt;line-height:1.65;color:#000;background:#fff;page-break-after:always;break-inside:avoid;box-sizing:border-box;">
          <h2 style="font-size:16pt;text-align:center;text-transform:uppercase;margin:0 0 6px;letter-spacing:1px;break-inside:avoid;">${escapeHtml(section.tipo === "indice" ? "ÍNDICE" : section.tipo === "introducao" ? "INTRODUÇÃO" : section.tipo === "conclusao" ? "CONCLUSÃO" : section.tipo === "bibliografia" ? "BIBLIOGRAFIA" : section.titulo)}</h2>
          <div style="width:60%;height:2px;background:#000;margin:0 auto 20px;"></div>
          ${buildPdfBodyHtml(section.conteudo)}
          ${section.numero && section.numero >= 4 ? `<div style="position:absolute;right:50px;bottom:30px;font-size:10pt;color:#86868B;">${section.numero}</div>` : ""}
        </div>
      `).join("")
      : `
        <div data-pdf-section style="padding:40px 50px;font-family:'Times New Roman',serif;font-size:12pt;line-height:1.65;color:#000;background:#fff;">
          ${buildPdfBodyHtml(normalizedContent)}
        </div>
      `;

    await exportHtmlToPdf({
      html: `${coverHtml}${titlePageHtml}${bodyHtml}`,
      filename: `${filename}.pdf`,
      overlayMessage: "A gerar ficheiro PDF...",
      containerWidth: 794,
      padding: "0",
      maxPages: Math.max(1, (coverData ? 2 : 0) + (sections.length || Math.ceil(normalizedContent.length / 2200))),
    });
  } catch (err) {
    console.error("PDF export error:", err);
    throw err;
  }
}
