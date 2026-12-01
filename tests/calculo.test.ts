import { describe, expect, it } from "vitest";
import { calcularMes, lisboa, CONFIG_PADRAO, type EntradaMes } from "../supabase/functions/_shared/calculo";

// Novembro de 2026: 1 = domingo, 2 = segunda. Feriado nacional 1/11 (domingo).
const base = (over: Partial<EntradaMes> = {}): EntradaMes => ({
  ano: 2026,
  mes: 11,
  diaria: 100,
  config: CONFIG_PADRAO,
  feriados: [{ data: "2026-11-01", nome: "Dia de Todos os Santos" }],
  batidas: [],
  ausencias: [],
  justificacoes: [],
  extras: [],
  hoje: "2026-12-01",
  ...over,
});

// Novembro em Lisboa é UTC+0, por isso "Z" = hora local.
const dia = (data: string, entrada: string, saida?: string) => [
  { tipo: "entrada" as const, ts: `${data}T${entrada}:00Z` },
  ...(saida ? [{ tipo: "saida" as const, ts: `${data}T${saida}:00Z` }] : []),
];

const d = (r: ReturnType<typeof calcularMes>, data: string) => r.dias.find((x) => x.data === data)!;

describe("lisboa", () => {
  it("converte para a hora de Lisboa, incluindo horário de verão", () => {
    expect(lisboa("2026-07-10T22:30:00Z")).toMatchObject({ data: "2026-07-10", hora: "23:30" });
    expect(lisboa("2026-07-10T23:30:00Z")).toMatchObject({ data: "2026-07-11", hora: "00:30" });
    expect(lisboa("2026-01-10T23:30:00Z")).toMatchObject({ data: "2026-01-10", hora: "23:30" });
  });
});

describe("calcularMes", () => {
  it("dia normal 08:00–17:00 = 8h, diária completa, sem extra nem atraso", () => {
    const r = calcularMes(base({ batidas: dia("2026-11-02", "08:00", "17:00") }));
    expect(d(r, "2026-11-02")).toMatchObject({
      estado: "trabalhado", entrada: "08:00", saida: "17:00",
      minutosTrabalhados: 480, minutosAtraso: 0, minutosExtra: 0,
    });
  });

  it("fins de semana são folga e feriados não são falta", () => {
    const r = calcularMes(base());
    expect(d(r, "2026-11-07").estado).toBe("folga");
    expect(d(r, "2026-11-08").estado).toBe("folga");
    expect(d(r, "2026-11-01").estado).toBe("folga"); // feriado ao domingo continua folga
    const r2 = calcularMes(base({ feriados: [{ data: "2026-11-02", nome: "Teste" }] }));
    expect(d(r2, "2026-11-02")).toMatchObject({ estado: "feriado", feriado: "Teste" });
  });

  it("dia útil passado sem registo = falta injustificada; justificação muda o estado", () => {
    const r = calcularMes(base({
      justificacoes: [
        { data: "2026-11-03", categoria: "doenca", estado: "aprovada" },
        { data: "2026-11-04", categoria: "doenca", estado: "pendente" },
        { data: "2026-11-05", categoria: "outro", estado: "rejeitada" },
      ],
    }));
    expect(d(r, "2026-11-02").estado).toBe("falta_injustificada");
    expect(d(r, "2026-11-03").estado).toBe("falta_justificada");
    expect(d(r, "2026-11-04").estado).toBe("justificacao_pendente");
    expect(d(r, "2026-11-05").estado).toBe("falta_injustificada");
    expect(r.bloqueios.some((b) => b.includes("04/11"))).toBe(true);
  });

  it("férias e baixa cobrem intervalos e não são falta", () => {
    const r = calcularMes(base({
      ausencias: [
        { inicio: "2026-10-28", fim: "2026-11-03", tipo: "ferias" },
        { inicio: "2026-11-10", fim: "2026-11-10", tipo: "baixa" },
      ],
    }));
    expect(d(r, "2026-11-02").estado).toBe("ferias");
    expect(d(r, "2026-11-03").estado).toBe("ferias");
    expect(d(r, "2026-11-04").estado).toBe("falta_injustificada");
    expect(d(r, "2026-11-10").estado).toBe("baixa");
    expect(r.totais.ferias).toBe(2);
    expect(r.totais.baixa).toBe(1);
  });

  it("atraso só conta acima da tolerância e não desconta valor", () => {
    const r = calcularMes(base({
      batidas: [...dia("2026-11-02", "08:09", "17:00"), ...dia("2026-11-03", "08:25", "17:00")],
    }));
    expect(d(r, "2026-11-02").minutosAtraso).toBe(0);
    expect(d(r, "2026-11-03").minutosAtraso).toBe(25);
    expect(r.totais.diasComAtraso).toBe(1);
    expect(r.valor.valorDias).toBe(200);
  });

  it("almoço só é descontado em dias com mais de 5h", () => {
    const r = calcularMes(base({
      batidas: [...dia("2026-11-02", "08:00", "12:00"), ...dia("2026-11-03", "08:00", "14:00")],
    }));
    expect(d(r, "2026-11-02").minutosTrabalhados).toBe(240);
    expect(d(r, "2026-11-03").minutosTrabalhados).toBe(300);
    expect(r.totais.minutosEmFalta).toBe(240 + 180);
  });

  it("quatro batidas com pausa real de almoço não descontam o almoço duas vezes", () => {
    const r = calcularMes(base({
      batidas: [...dia("2026-11-02", "08:00", "12:00"), ...dia("2026-11-02", "13:00", "17:00")],
    }));
    expect(d(r, "2026-11-02").minutosTrabalhados).toBe(480);
  });

  it("hora extra é registada mas só paga se aprovada", () => {
    const r = calcularMes(base({
      batidas: [...dia("2026-11-02", "08:00", "19:00"), ...dia("2026-11-03", "08:00", "18:00")],
      extras: [{ data: "2026-11-02", minutos: 120 }],
    }));
    expect(d(r, "2026-11-02").minutosExtra).toBe(120);
    expect(d(r, "2026-11-03").minutosExtra).toBe(60);
    expect(r.totais.minutosExtraRegistados).toBe(180);
    expect(r.totais.minutosExtraAprovados).toBe(120);
    expect(r.valor.valorHora).toBe(12.5);
    expect(r.valor.valorExtras).toBe(25);
    expect(r.valor.total).toBe(225);
  });

  it("multiplicador de extra é aplicado", () => {
    const r = calcularMes(base({
      config: { ...CONFIG_PADRAO, multiplicadorExtra: 1.5 },
      batidas: dia("2026-11-02", "08:00", "18:00"),
      extras: [{ data: "2026-11-02", minutos: 60 }],
    }));
    expect(r.valor.valorExtras).toBe(18.75);
  });

  it("trabalho ao fim de semana conta como dia e todas as horas como extra", () => {
    const r = calcularMes(base({ batidas: dia("2026-11-07", "08:00", "13:00") }));
    expect(d(r, "2026-11-07")).toMatchObject({ estado: "trabalhado", minutosExtra: 300 });
    expect(d(r, "2026-11-07").notas.join()).toMatch(/descanso/);
    expect(r.totais.diasTrabalhados).toBe(1);
  });

  it("entrada sem saída num dia passado é incompleto e bloqueia o fecho", () => {
    const r = calcularMes(base({ batidas: dia("2026-11-02", "08:00") }));
    expect(d(r, "2026-11-02").estado).toBe("incompleto");
    expect(r.bloqueios.join()).toMatch(/02\/11.*saída/);
  });

  it("hoje em curso e dias futuros não são falta", () => {
    const r = calcularMes(base({ hoje: "2026-11-10", batidas: dia("2026-11-10", "08:00") }));
    expect(d(r, "2026-11-10").estado).toBe("em_curso");
    expect(d(r, "2026-11-11").estado).toBe("futuro");
    expect(r.bloqueios).toEqual(expect.arrayContaining([expect.stringMatching(/mês ainda não terminou/)]));
  });

  it("batidas suspeitas aparecem marcadas", () => {
    const r = calcularMes(base({
      batidas: [
        { tipo: "entrada", ts: "2026-11-02T08:00:00Z", suspeita: true, motivoSuspeita: "Fora do raio" },
        { tipo: "saida", ts: "2026-11-02T17:00:00Z" },
      ],
    }));
    expect(d(r, "2026-11-02").suspeita).toBe(true);
    expect(r.totais.batidasSuspeitas).toBe(1);
  });

  it("totais e valor do mês", () => {
    const r = calcularMes(base({
      batidas: [...dia("2026-11-02", "08:00", "17:00"), ...dia("2026-11-03", "08:00", "17:00")],
    }));
    expect(r.totais.diasUteis).toBe(21); // seg–sex de nov/2026 (1/11 é domingo)
    expect(r.totais.diasTrabalhados).toBe(2);
    expect(r.totais.faltasInjustificadas).toBe(19);
    expect(r.valor).toMatchObject({ diaria: 100, valorDias: 200, total: 200 });
  });

  it("dias antes do início de atividade não contam como falta nem dia útil", () => {
    const r = calcularMes(base({ inicioAtividade: "2026-11-16", batidas: dia("2026-11-16", "08:00", "17:00") }));
    expect(d(r, "2026-11-13").estado).toBe("fora_periodo");
    expect(d(r, "2026-11-16").estado).toBe("trabalhado");
    expect(r.totais.diasUteis).toBe(11);
    expect(r.totais.faltasInjustificadas).toBe(10);
  });

  it("sem diária definida bloqueia o fecho", () => {
    const r = calcularMes(base({ diaria: null }));
    expect(r.bloqueios.join()).toMatch(/Diária/);
    expect(r.valor.total).toBe(0);
  });
});
