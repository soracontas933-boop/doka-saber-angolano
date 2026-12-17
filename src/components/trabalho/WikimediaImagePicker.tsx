import { useState } from "react";
import { ExternalLink, Image as ImageIcon, Loader2, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  createWikimediaMarkdown,
  searchWikimediaCommons,
  type WikimediaImageResult,
} from "@/lib/wikimedia-commons";

interface WikimediaImagePickerProps {
  title: string;
  content: string;
  discipline: string;
  className: string;
  onInsert: (markdown: string) => void;
}

export default function WikimediaImagePicker({
  title,
  content,
  discipline,
  className,
  onInsert,
}: WikimediaImagePickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WikimediaImageResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [verifiedMissingMetadata, setVerifiedMissingMetadata] = useState(false);

  const selected = results.find((result) => result.pageId === selectedId) || null;

  const search = async () => {
    setLoading(true);
    setSearched(true);
    setSelectedId(null);
    try {
      const nextResults = await searchWikimediaCommons(title, content, discipline, className, query);
      setResults(nextResults);
      if (!nextResults.length) toast.info("Não encontrámos imagens adequadas. Tenta termos mais específicos.");
    } catch (error) {
      console.error("Erro ao pesquisar no Wikimedia Commons:", error);
      toast.error(error instanceof Error ? error.message : "Não foi possível pesquisar imagens agora.");
    } finally {
      setLoading(false);
    }
  };

  const insert = () => {
    if (!selected) return;
    if (!selected.hasVerifiedAttribution && !verifiedMissingMetadata) {
      toast.error("Verifica primeiro a autoria e a licença na página original do Wikimedia Commons.");
      return;
    }
    onInsert(createWikimediaMarkdown(selected));
    toast.success("Imagem e atribuição inseridas nesta secção.");
    setSelectedId(null);
    setVerifiedMissingMetadata(false);
  };

  return (
    <div className="mt-5 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-3 print:hidden">
      <div className="mb-2 flex items-center gap-2">
        <ImageIcon className="h-4 w-4 text-primary" />
        <div>
          <p className="text-xs font-semibold">Adicionar imagem de referência</p>
          <p className="text-[10px] text-muted-foreground">Pesquisa no Wikimedia Commons; escolhe manualmente e mantém os créditos.</p>
        </div>
      </div>

      <div className="flex gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") void search(); }}
          placeholder={`Pesquisar imagens sobre “${title}”`}
          className="h-8 bg-background text-xs"
          aria-label={`Pesquisar imagens para ${title}`}
        />
        <Button type="button" size="sm" className="h-8 shrink-0" onClick={() => void search()} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          <span className="sr-only">Pesquisar</span>
        </Button>
      </div>

      {searched && !loading && !results.length && (
        <p className="mt-2 text-[10px] text-muted-foreground">Nenhum resultado. Experimenta pesquisar em inglês ou usar o nome científico do tema.</p>
      )}

      {results.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {results.map((result) => {
            const active = result.pageId === selectedId;
            return (
              <button
                type="button"
                key={result.pageId}
                onClick={() => { setSelectedId(result.pageId); setVerifiedMissingMetadata(false); }}
                className={`overflow-hidden rounded-lg border text-left transition-colors ${active ? "border-primary ring-2 ring-primary/30" : "border-border bg-background hover:border-primary/50"}`}
              >
                <img src={result.thumbnailUrl} alt={result.altText} className="h-28 w-full object-cover" loading="lazy" />
                <span className="block p-2">
                  <span className="block truncate text-[11px] font-medium">{result.title}</span>
                  <span className="mt-1 block line-clamp-2 text-[10px] text-muted-foreground">{result.description}</span>
                  <span className="mt-1 flex items-center gap-1 text-[9px] text-muted-foreground">
                    <ShieldCheck className="h-3 w-3" /> {result.license || "Licença não informada"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="mt-3 rounded-lg border border-border bg-background p-2 text-[10px]">
          <p className="font-semibold">{selected.title}</p>
          <p className="mt-1 text-muted-foreground">Autor/crédito: {selected.author || "não informado"}</p>
          <p className="text-muted-foreground">Licença: {selected.license || "não informada"}</p>
          <a href={selected.pageUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary underline">
            Ver página original <ExternalLink className="h-3 w-3" />
          </a>
          {!selected.hasVerifiedAttribution && (
            <label className="mt-2 flex items-start gap-2 text-muted-foreground">
              <Checkbox checked={verifiedMissingMetadata} onCheckedChange={(value) => setVerifiedMissingMetadata(value === true)} />
              <span>Confirmei manualmente a autoria e a licença na página original.</span>
            </label>
          )}
          <Button type="button" size="sm" className="mt-2 h-8 w-full" onClick={insert}>
            Inserir imagem e créditos nesta secção
          </Button>
        </div>
      )}
    </div>
  );
}
