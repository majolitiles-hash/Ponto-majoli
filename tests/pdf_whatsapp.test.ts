import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { writeFileSync, mkdirSync } from "node:fs";
import { calcularMes, CONFIG_PADRAO } from "../supabase/functions/_shared/calculo";
import { gerarPdfFecho } from "../supabase/functions/_shared/pdf";
import { enviar, payloadModelo } from "../supabase/functions/_shared/whatsapp";

const resumo = calcularMes({
  ano: 2026, mes: 11, diaria: 95, config: CONFIG_PADRAO,
  feriados: [{ data: "2026-11-01", nome: "Dia de Todos os Santos" }],
  batidas: [
    { tipo: "entrada", ts: "2026-11-02T08:05:00Z" }, { tipo: "saida", ts: "2026-11-02T17:00:00Z" },
    { tipo: "entrada", ts: "2026-11-03T08:30:00Z", suspeita: true, motivoSuspeita: "Fora do raio: 812 m de Obra Alvalade" },
    { tipo: "saida", ts: "2026-11-03T18:30:00Z" },
  ],
  ausencias: [{ inicio: "2026-11-16", fim: "2026-11-20", tipo: "ferias" }],
  justificacoes: [{ data: "2026-11-04", categoria: "doenca", estado: "aprovada" }],
  extras: [{ data: "2026-11-03", minutos: 60 }],
  hoje: "2026-12-01",
});

describe("PDF do fecho", () => {
  it("gera um PDF válido com acentos e €", async () => {
    const bytes = await gerarPdfFecho({
      empresa: "Majoli Tiles", nome: "João Conceição", funcao: "Ladrilhador",
      resumo, ajusteValor: -10, notaAjuste: "Adiantamento dia 15", geradoEm: new Date("2026-12-01T07:00:00Z"),
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const lido = await PDFDocument.load(bytes);
    expect(lido.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(lido.getTitle()).toContain("novembro de 2026");
    mkdirSync("tests/output", { recursive: true });
    writeFileSync("tests/output/exemplo-fecho.pdf", bytes);
  });
});

describe("WhatsApp", () => {
  it("monta o payload do modelo com documento no cabeçalho", () => {
    const p = payloadModelo("+351 912 345 678", "fechamento", ["João", "novembro de 2026", "2", "200,00 €"], "pt_PT",
      { link: "https://x/y.pdf", nomeFicheiro: "fecho.pdf" });
    expect(p.to).toBe("351912345678");
    expect(p.template.name).toBe("ponto_fechamento");
    expect(p.template.components[0]).toMatchObject({ type: "header" });
    expect(p.template.components[1]).toMatchObject({ type: "body", parameters: [{ text: "João" }, {}, {}, {}] });
  });

  it("em modo simulado não faz pedidos de rede", async () => {
    const r = await enviar({ modo: "simulado" }, payloadModelo("+351912345678", "alerta_entrada", ["João", "02/11"]));
    expect(r).toMatchObject({ ok: true, estado: "simulada" });
  });

  it("em modo real sem credenciais devolve erro em vez de rebentar", async () => {
    const r = await enviar({ modo: "real" }, payloadModelo("+351912345678", "alerta_entrada", ["João", "02/11"]));
    expect(r.ok).toBe(false);
  });
});
