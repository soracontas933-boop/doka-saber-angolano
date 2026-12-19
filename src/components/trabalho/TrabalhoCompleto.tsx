import React, { useRef, useCallback, useState } from "react";
import PaginaA4 from "./PaginaA4";
import CapaPage, { FolhaRostoPage } from "./CapaPage";
import EditableSection, { type EditedSection } from "./EditableSection";
import FloatingToolbar from "./FloatingToolbar";
import { parseTrabalhoSections, renderMarkdownToHTML } from "@/lib/trabalho-parser";
import type { CoverPageData } from "@/lib/export-utils";
import WikimediaImagePicker from "./WikimediaImagePicker";

interface TrabalhoCompletoProps {
  conteudo: string;
  coverData: CoverPageData;
  capaImageUrl?: string | null;
  logoUrl?: string | null;
  editable?: boolean;
  onContentChange?: (updatedHtml: string) => void;
}

const SectionContent: React.FC<{ titulo: string; html: string; tipo: string }> = ({ titulo, html, tipo }) => {
  const tituloDisplay = tipo === "indice" ? "ÍNDICE"
    : tipo === "introducao" ? "INTRODUÇÃO"
    : tipo === "conclusao" ? "CONCLUSÃO"
    : tipo === "bibliografia" ? "BIBLIOGRAFIA"
    : titulo;

  return (
    <div className="secao-wrapper">
      <h2 className="secao-titulo">{tituloDisplay}</h2>
      <div className="secao-divisor" />
      <div
        className="secao-conteudo"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
};

function htmlToMarkdown(html: string): string {
  if (typeof document === "undefined") return html;

  const root = document.createElement("div");
  root.innerHTML = html;

  const renderNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const element = node as HTMLElement;
    const children = Array.from(element.childNodes).map(renderNode).join("");
    const tag = element.tagName.toLowerCase();

    if (tag === "br") return "\n";
    if (tag === "img") {
      const src = element.getAttribute("src");
      const alt = element.getAttribute("alt") || "Imagem de referência";
      return src ? `![${alt}](${src})` : "";
    }
    if (tag === "strong" || tag === "b") return `**${children.trim()}**`;
    if (tag === "em" || tag === "i") return `*${children.trim()}*`;
    if (/^h[1-4]$/.test(tag)) return `${"#".repeat(Number(tag.slice(1)))} ${children.trim()}\n\n`;
    if (tag === "li") return `- ${children.trim()}\n`;
    if (["p", "div", "article", "aside", "figure"].includes(tag)) return `${children.trim()}\n\n`;
    return children;
  };

  return Array.from(root.childNodes)
    .map(renderNode)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const TrabalhoCompleto: React.FC<TrabalhoCompletoProps> = ({ conteudo, coverData, capaImageUrl, logoUrl, editable = false, onContentChange }) => {
  const sections = parseTrabalhoSections(conteudo);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const [editedSections, setEditedSections] = useState<Map<number, EditedSection>>(new Map());

  const registerRef = useCallback((index: number, el: HTMLDivElement | null) => {
    contentRefs.current.set(index, el);
  }, []);

  const handleSectionChange = useCallback((data: EditedSection) => {
    setEditedSections(prev => {
      const next = new Map(prev);
      next.set(data.index, data);
      return next;
    });

    // Rebuild full HTML content and notify parent
    if (onContentChange) {
      // We rebuild from the sections + edits
      const updatedParts = sections.map((section, i) => {
        const edited = i === data.index ? data : editedSections.get(i);
        const titulo = edited?.titulo || section.titulo;
        const sectionContent = edited ? htmlToMarkdown(edited.html) : section.conteudo;
        return `## ${titulo}\n\n${sectionContent}`;
      });
      onContentChange(updatedParts.join("\n\n"));
    }
  }, [sections, editedSections, onContentChange]);

  return (
    <div className="trabalho-completo shadow-apple-card" id="trabalho-completo" ref={containerRef}>
      {editable && <FloatingToolbar containerRef={containerRef} />}

      {/* PÁGINA 1 — CAPA */}
      <PaginaA4 tipo="capa">
        <CapaPage data={coverData} capaImageUrl={capaImageUrl} logoUrl={logoUrl} />
      </PaginaA4>

      <PaginaA4 tipo="capa">
        <FolhaRostoPage data={coverData} />
      </PaginaA4>

      {/* DEMAIS PÁGINAS */}
      {sections.map((section, index) => (
        <PaginaA4
          key={index}
          tipo={section.tipo === "indice" ? "indice" : "conteudo"}
          numero={section.numero}
        >
          {editable ? (
            <EditableSection
              titulo={section.titulo}
              html={renderMarkdownToHTML(section.conteudo)}
              tipo={section.tipo}
              index={index}
              onContentChange={handleSectionChange}
              registerRef={registerRef}
            />
          ) : (
            <SectionContent
              titulo={section.titulo}
              html={renderMarkdownToHTML(section.conteudo)}
              tipo={section.tipo}
            />
          )}
          {section.tipo === "capitulo" && onContentChange && !/!\[[^\]]*\]\(https?:\/\/[^\s)]+\)/.test(section.conteudo) && (
            <WikimediaImagePicker
              title={section.titulo}
              content={section.conteudo}
              discipline={coverData.disciplina || "Educação"}
              className={coverData.classe || ""}
              onInsert={(markdown) => {
                const updatedParts = sections.map((item, itemIndex) => {
                  const edited = editedSections.get(itemIndex);
                  const title = edited?.titulo || item.titulo;
                  const body = edited ? htmlToMarkdown(edited.html) : item.conteudo;
                  const nextBody = itemIndex === index ? `${body}\n\n${markdown}` : body;
                  return `## ${title}\n\n${nextBody}`;
                });
                onContentChange(updatedParts.join("\n\n"));
              }}
            />
          )}
        </PaginaA4>
      ))}
    </div>
  );
};

export default TrabalhoCompleto;
