// Gera o PDF do fecho mensal de um trabalhador.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  type ResumoMes, ROTULO_ESTADO, NOMES_MESES, fmtEuro, fmtHoras, fmtData,
} from "./calculo.ts";

export interface DadosPdf {
  empresa: string;
  nome: string;
  funcao: string;
  resumo: ResumoMes;
  ajusteValor: number;
  notaAjuste?: string | null;
  geradoEm: Date;
}

const NAVY = rgb(0.106, 0.227, 0.42);
const CINZA = rgb(0.42, 0.47, 0.56);
const LINHA = rgb(0.88, 0.9, 0.94);
const VERMELHO = rgb(0.75, 0.15, 0.15);

// As fontes padrão do PDF (WinAnsi) não têm alguns espaços Unicode usados pelo Intl.
const limpar = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[^\x20-\x7e\u00a1-\u00ff\u20ac\u2014\u2013\u2026]/g, "?");
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export async function gerarPdfFecho(d: DadosPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const r = d.resumo;
  const mesNome = `${NOMES_MESES[r.mes - 1]} de ${r.ano}`;
  pdf.setTitle(`Fecho ${mesNome} — ${d.nome}`);
  pdf.setAuthor(d.empresa);

  let page: PDFPage = pdf.addPage([595.28, 841.89]);
  const M = 40;
  let y = 800;
  const txt = (s: string, x: number, yy: number, o: { f?: PDFFont; s?: number; c?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(limpar(s), { x, y: yy, size: o.s ?? 9, font: o.f ?? fonte, color: o.c ?? rgb(0.1, 0.14, 0.25) });
  const txtDir = (s: string, xDir: number, yy: number, o: { f?: PDFFont; s?: number; c?: ReturnType<typeof rgb> } = {}) => {
    const f = o.f ?? fonte;
    txt(s, xDir - f.widthOfTextAtSize(limpar(s), o.s ?? 9), yy, o);
  };

  // Cabeçalho
  page.drawRectangle({ x: 0, y: 770, width: 595.28, height: 72, color: NAVY });
  txt(d.empresa, M, 812, { f: negrito, s: 16, c: rgb(1, 1, 1) });
  txt(`Fecho mensal — ${mesNome}`, M, 792, { s: 11, c: rgb(0.85, 0.89, 0.96) });
  txtDir(`Gerado em ${d.geradoEm.toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" })}`, 555, 792, { s: 9, c: rgb(0.85, 0.89, 0.96) });
  y = 745;
  txt(d.nome, M, y, { f: negrito, s: 14 });
  txt(`${d.funcao} · Diária ${fmtEuro(r.valor.diaria)} · Valor-hora ${fmtEuro(r.valor.valorHora)}`, M, y - 16, { c: CINZA });
  y -= 40;

  // Resumo em duas colunas
  const t = r.totais;
  const linhasResumo: [string, string][] = [
    ["Dias úteis no mês", String(t.diasUteis)],
    ["Dias trabalhados", String(t.diasTrabalhados)],
    ["Horas trabalhadas", fmtHoras(t.minutosTrabalhados)],
    ["Horas em falta (dias curtos)", fmtHoras(t.minutosEmFalta)],
    ["Faltas injustificadas", String(t.faltasInjustificadas)],
    ["Faltas justificadas", String(t.faltasJustificadas)],
    ["Férias / Baixa / Outras", `${t.ferias} / ${t.baixa} / ${t.outrasAusencias}`],
    ["Feriados", String(t.feriados)],
    ["Atrasos", `${t.diasComAtraso} dia(s), ${fmtHoras(t.minutosAtraso)}`],
    ["Horas extra registadas", fmtHoras(t.minutosExtraRegistados)],
    ["Horas extra aprovadas", fmtHoras(t.minutosExtraAprovados)],
    ["Batidas com localização suspeita", String(t.batidasSuspeitas)],
  ];
  const meio = Math.ceil(linhasResumo.length / 2);
  linhasResumo.forEach(([k, v], i) => {
    const col = i < meio ? 0 : 1;
    const yy = y - (i % meio) * 15;
    const x0 = M + col * 265;
    txt(k, x0, yy, { c: CINZA });
    txtDir(v, x0 + 245, yy, { f: negrito });
  });
  y -= meio * 15 + 10;

  // Valor
  page.drawRectangle({ x: M, y: y - 62, width: 515, height: 66, color: rgb(0.96, 0.97, 0.99), borderColor: LINHA, borderWidth: 1 });
  const total = Math.round((r.valor.total + d.ajusteValor) * 100) / 100;
  txt(`${t.diasTrabalhados} dias × ${fmtEuro(r.valor.diaria)}`, M + 10, y - 12);
  txtDir(fmtEuro(r.valor.valorDias), 545, y - 12);
  txt(`Horas extra aprovadas (${fmtHoras(t.minutosExtraAprovados)})`, M + 10, y - 26);
  txtDir(fmtEuro(r.valor.valorExtras), 545, y - 26);
  txt(`Ajuste${d.notaAjuste ? `: ${d.notaAjuste.slice(0, 70)}` : ""}`, M + 10, y - 40);
  txtDir(fmtEuro(d.ajusteValor), 545, y - 40);
  txt("TOTAL A RECEBER", M + 10, y - 56, { f: negrito, s: 11 });
  txtDir(fmtEuro(total), 545, y - 56, { f: negrito, s: 11, c: NAVY });
  y -= 85;

  // Tabela diária
  const cols = [M, M + 38, M + 66, M + 172, M + 212, M + 252, M + 292, M + 330];
  const cabecalho = () => {
    page.drawRectangle({ x: M, y: y - 4, width: 515, height: 15, color: NAVY });
    ["Data", "Dia", "Estado", "Entrada", "Saída", "Horas", "Extra", "Notas"].forEach((h, i) =>
      txt(h, cols[i] + 2, y, { f: negrito, s: 8, c: rgb(1, 1, 1) }));
    y -= 15;
  };
  cabecalho();
  for (const dia of r.dias) {
    if (y < 50) {
      page = pdf.addPage([595.28, 841.89]);
      y = 800;
      cabecalho();
    }
    const falta = dia.estado === "falta_injustificada" || dia.estado === "incompleto";
    const cor = falta ? VERMELHO : dia.estado === "folga" || dia.estado === "futuro" ? CINZA : undefined;
    const estado = dia.feriado && dia.estado === "feriado" ? `Feriado` : ROTULO_ESTADO[dia.estado];
    const notas = [dia.feriado, dia.minutosAtraso ? `Atraso ${dia.minutosAtraso} min` : "", ...dia.notas]
      .filter(Boolean).join("; ");
    const vals = [
      fmtData(dia.data), SEMANA[dia.diaSemana], estado, dia.entrada ?? "", dia.saida ?? "",
      dia.minutosTrabalhados ? fmtHoras(dia.minutosTrabalhados) : "",
      dia.minutosExtra ? fmtHoras(dia.minutosExtra) : "",
      notas.length > 48 ? notas.slice(0, 47) + "…" : notas,
    ];
    vals.forEach((v, i) => txt(v, cols[i] + 2, y, { s: 8, c: cor }));
    page.drawLine({ start: { x: M, y: y - 4 }, end: { x: M + 515, y: y - 4 }, thickness: 0.5, color: LINHA });
    y -= 14;
  }

  // Rodapé em todas as páginas
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    p.drawText(limpar(`Registo de tempos de trabalho — ${d.nome} — ${mesNome} — página ${i + 1}/${paginas.length}`), {
      x: M, y: 25, size: 7, font: fonte, color: CINZA,
    });
  });
  return pdf.save();
}
