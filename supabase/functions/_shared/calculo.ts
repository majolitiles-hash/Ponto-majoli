// Regras de cálculo do mês (ver docs/SPEC.md). Módulo puro: sem rede, sem Deno/Node APIs,
// usado tanto no app (browser) como nas Edge Functions (PDF), para darem sempre o mesmo resultado.

export const FUSO = "Europe/Lisbon";

export interface Config {
  horaInicio: string; // "08:00"
  horaFim: string; // "17:00"
  almocoMin: number;
  toleranciaMin: number;
  multiplicadorExtra: number;
}

export const CONFIG_PADRAO: Config = {
  horaInicio: "08:00",
  horaFim: "17:00",
  almocoMin: 60,
  toleranciaMin: 10,
  multiplicadorExtra: 1,
};

export interface Batida {
  id?: string;
  tipo: "entrada" | "saida";
  ts: string; // ISO
  suspeita?: boolean;
  motivoSuspeita?: string | null;
  origem?: string;
}
export interface Ausencia { inicio: string; fim: string; tipo: "ferias" | "baixa" | "outra" }
export interface Justificacao { data: string; categoria: string; estado: "pendente" | "aprovada" | "rejeitada" }
export interface Extra { data: string; minutos: number }
export interface Feriado { data: string; nome: string }

export interface EntradaMes {
  ano: number;
  mes: number; // 1–12
  diaria: number | null;
  config: Config;
  feriados: Feriado[];
  batidas: Batida[]; // só batidas efetivas (não anuladas)
  ausencias: Ausencia[];
  justificacoes: Justificacao[];
  extras: Extra[];
  hoje: string; // YYYY-MM-DD em Lisboa
  inicioAtividade?: string | null; // dias anteriores não contam (admissão a meio do mês)
}

export type EstadoDia =
  | "trabalhado" | "incompleto" | "em_curso" | "folga" | "feriado" | "ferias" | "baixa"
  | "ausencia" | "falta_justificada" | "falta_injustificada" | "justificacao_pendente"
  | "sem_registo" | "futuro" | "fora_periodo";

export const ROTULO_ESTADO: Record<EstadoDia, string> = {
  trabalhado: "Trabalhado",
  incompleto: "Sem saída",
  em_curso: "Em curso",
  folga: "Folga",
  feriado: "Feriado",
  ferias: "Férias",
  baixa: "Baixa",
  ausencia: "Ausência",
  falta_justificada: "Falta justificada",
  falta_injustificada: "Falta injustificada",
  justificacao_pendente: "Justificação pendente",
  sem_registo: "Sem registo",
  futuro: "—",
  fora_periodo: "Antes do início",
};

export const CATEGORIAS_JUSTIFICACAO: Record<string, string> = {
  doenca: "Doença",
  acidente: "Acidente",
  assistencia_familiar: "Assistência a familiar",
  falecimento_familiar: "Falecimento de familiar",
  casamento: "Casamento",
  provas_escolares: "Provas escolares",
  obrigacao_legal: "Obrigação legal",
  outro: "Outro motivo",
};

export interface Dia {
  data: string;
  diaSemana: number; // 0 = domingo
  estado: EstadoDia;
  feriado?: string;
  entrada?: string;
  saida?: string;
  minutosTrabalhados: number;
  minutosAtraso: number;
  minutosExtra: number;
  minutosExtraAprovados: number;
  suspeita: boolean;
  notas: string[];
}

export interface ResumoMes {
  ano: number;
  mes: number;
  dias: Dia[];
  totais: {
    diasUteis: number;
    diasTrabalhados: number;
    faltasInjustificadas: number;
    faltasJustificadas: number;
    justificacoesPendentes: number;
    ferias: number;
    baixa: number;
    outrasAusencias: number;
    feriados: number;
    folgas: number;
    minutosTrabalhados: number;
    minutosEmFalta: number;
    minutosAtraso: number;
    diasComAtraso: number;
    minutosExtraRegistados: number;
    minutosExtraAprovados: number;
    batidasSuspeitas: number;
  };
  valor: { diaria: number; valorHora: number; valorDias: number; valorExtras: number; total: number };
  bloqueios: string[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const hhmmParaMin = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return a * 60 + b;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
export const fmtData = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const fmtLisboa = new Intl.DateTimeFormat("en-GB", {
  timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
});
const DIAS_SEMANA: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Data, hora e dia da semana em Lisboa para um instante. */
export function lisboa(ts: string | Date) {
  const partes: Record<string, string> = {};
  for (const p of fmtLisboa.formatToParts(typeof ts === "string" ? new Date(ts) : ts)) partes[p.type] = p.value;
  const hora = `${partes.hour}:${partes.minute}`;
  return {
    data: `${partes.year}-${partes.month}-${partes.day}`,
    hora,
    minutos: hhmmParaMin(hora),
    diaSemana: DIAS_SEMANA[partes.weekday],
  };
}

export const jornadaMin = (c: Config) => hhmmParaMin(c.horaFim) - hhmmParaMin(c.horaInicio) - c.almocoMin;

function diasDoMes(ano: number, mes: number) {
  const n = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => {
    const data = `${ano}-${pad(mes)}-${pad(i + 1)}`;
    return { data, diaSemana: new Date(Date.UTC(ano, mes - 1, i + 1)).getUTCDay() };
  });
}

interface Intervalos { minutos: number; aberto: boolean; notas: string[]; entrada?: string; saida?: string; inicioMin?: number }

/** Emparelha entradas e saídas do dia e desconta o almoço não gozado. */
function intervalosDoDia(batidas: Batida[], c: Config): Intervalos {
  const ord = batidas
    .map((b) => ({ ...b, l: lisboa(b.ts) }))
    .sort((a, b) => a.ts.localeCompare(b.ts));
  const notas: string[] = [];
  let aberto: number | null = null;
  let bruto = 0;
  let pausas = 0;
  let ultimaSaida: number | null = null;
  let inicioMin: number | undefined;
  let entrada: string | undefined;
  let saida: string | undefined;

  for (const b of ord) {
    if (b.tipo === "entrada") {
      if (aberto !== null) { notas.push(`Entrada repetida às ${b.l.hora}`); continue; }
      aberto = b.l.minutos;
      if (inicioMin === undefined) { inicioMin = b.l.minutos; entrada = b.l.hora; }
      if (ultimaSaida !== null) pausas += b.l.minutos - ultimaSaida;
    } else {
      if (aberto === null) { notas.push(`Saída sem entrada às ${b.l.hora}`); continue; }
      bruto += b.l.minutos - aberto;
      aberto = null;
      ultimaSaida = b.l.minutos;
      saida = b.l.hora;
    }
  }
  let minutos = bruto;
  if (bruto > 300) minutos -= Math.max(0, c.almocoMin - pausas);
  return { minutos: Math.max(0, minutos), aberto: aberto !== null, notas, entrada, saida, inicioMin };
}

export function calcularMes(e: EntradaMes): ResumoMes {
  const c = e.config;
  const jornada = jornadaMin(c);
  const feriados = new Map(e.feriados.map((f) => [f.data, f.nome]));
  const just = new Map(e.justificacoes.map((j) => [j.data, j]));
  const extras = new Map(e.extras.map((x) => [x.data, x.minutos]));
  const porDia = new Map<string, Batida[]>();
  for (const b of e.batidas) {
    const k = lisboa(b.ts).data;
    porDia.set(k, [...(porDia.get(k) ?? []), b]);
  }
  const ausenciaEm = (data: string) => e.ausencias.find((a) => a.inicio <= data && data <= a.fim);

  const bloqueios: string[] = [];
  const dias: Dia[] = diasDoMes(e.ano, e.mes).map(({ data, diaSemana }) => {
    const fimDeSemana = diaSemana === 0 || diaSemana === 6;
    const feriado = feriados.get(data);
    const util = !fimDeSemana && !feriado;
    const bs = porDia.get(data) ?? [];
    const dia: Dia = {
      data, diaSemana, estado: "futuro", feriado, minutosTrabalhados: 0, minutosAtraso: 0,
      minutosExtra: 0, minutosExtraAprovados: 0, suspeita: bs.some((b) => b.suspeita), notas: [],
    };
    for (const b of bs) if (b.suspeita) dia.notas.push(`Suspeita: ${b.motivoSuspeita ?? "localização"}`);
    for (const b of bs) if (b.origem === "admin") dia.notas.push("Corrigido pelo admin");

    if (bs.length === 0 && e.inicioAtividade && data < e.inicioAtividade) {
      dia.estado = "fora_periodo";
      return dia;
    }

    if (bs.length > 0) {
      const iv = intervalosDoDia(bs, c);
      dia.notas.push(...iv.notas);
      dia.entrada = iv.entrada;
      dia.saida = iv.saida;
      dia.minutosTrabalhados = iv.minutos;
      if (iv.aberto) {
        dia.estado = data === e.hoje ? "em_curso" : "incompleto";
        if (dia.estado === "incompleto") bloqueios.push(`${fmtData(data)}: entrada sem saída — corrigir antes de aprovar`);
      } else {
        dia.estado = "trabalhado";
      }
      if (util) {
        if (iv.inicioMin !== undefined && iv.inicioMin > hhmmParaMin(c.horaInicio) + c.toleranciaMin) {
          dia.minutosAtraso = iv.inicioMin - hhmmParaMin(c.horaInicio);
        }
        if (dia.estado === "trabalhado") dia.minutosExtra = Math.max(0, iv.minutos - jornada);
      } else {
        dia.notas.push(`Trabalho em dia de descanso${feriado ? ` (${feriado})` : ""}`);
        dia.minutosExtra = iv.minutos;
      }
      dia.minutosExtraAprovados = Math.min(extras.get(data) ?? 0, dia.minutosExtra);
      return dia;
    }

    if (fimDeSemana) { dia.estado = "folga"; return dia; }
    if (feriado) { dia.estado = "feriado"; return dia; }
    const aus = ausenciaEm(data);
    if (aus) { dia.estado = aus.tipo === "outra" ? "ausencia" : aus.tipo; return dia; }
    const j = just.get(data);
    if (j?.estado === "aprovada") { dia.estado = "falta_justificada"; return dia; }
    if (j?.estado === "pendente") {
      dia.estado = "justificacao_pendente";
      bloqueios.push(`${fmtData(data)}: justificação por decidir`);
      return dia;
    }
    if (data < e.hoje) { dia.estado = "falta_injustificada"; return dia; }
    dia.estado = data === e.hoje ? "sem_registo" : "futuro";
    return dia;
  });

  const conta = (...es: EstadoDia[]) => dias.filter((d) => es.includes(d.estado)).length;
  const soma = (f: (d: Dia) => number) => dias.reduce((a, d) => a + f(d), 0);
  const diasTrabalhados = conta("trabalhado", "incompleto", "em_curso");
  const ultimoDia = dias[dias.length - 1].data;
  if (ultimoDia >= e.hoje) bloqueios.push("O mês ainda não terminou");
  if (e.diaria == null) bloqueios.push("Diária não definida para este trabalhador");

  const diaria = e.diaria ?? 0;
  const valorHora = jornada > 0 ? round2(diaria / (jornada / 60)) : 0;
  const minutosExtraAprovados = soma((d) => d.minutosExtraAprovados);
  const valorDias = round2(diasTrabalhados * diaria);
  const valorExtras = round2((minutosExtraAprovados / 60) * (diaria / (jornada / 60)) * c.multiplicadorExtra);

  return {
    ano: e.ano,
    mes: e.mes,
    dias,
    totais: {
      diasUteis: dias.filter((d) => d.diaSemana !== 0 && d.diaSemana !== 6 && !d.feriado && d.estado !== "fora_periodo").length,
      diasTrabalhados,
      faltasInjustificadas: conta("falta_injustificada"),
      faltasJustificadas: conta("falta_justificada"),
      justificacoesPendentes: conta("justificacao_pendente"),
      ferias: conta("ferias"),
      baixa: conta("baixa"),
      outrasAusencias: conta("ausencia"),
      feriados: conta("feriado"),
      folgas: conta("folga"),
      minutosTrabalhados: soma((d) => d.minutosTrabalhados),
      minutosEmFalta: soma((d) =>
        d.estado === "trabalhado" && d.diaSemana !== 0 && d.diaSemana !== 6 && !d.feriado
          ? Math.max(0, jornada - d.minutosTrabalhados) : 0),
      minutosAtraso: soma((d) => d.minutosAtraso),
      diasComAtraso: dias.filter((d) => d.minutosAtraso > 0).length,
      minutosExtraRegistados: soma((d) => d.minutosExtra),
      minutosExtraAprovados,
      batidasSuspeitas: e.batidas.filter((b) => b.suspeita).length,
    },
    valor: { diaria, valorHora, valorDias, valorExtras, total: round2(valorDias + valorExtras) },
    bloqueios,
  };
}

export const fmtHoras = (min: number) => {
  const m = Math.max(0, Math.round(min));
  return `${Math.floor(m / 60)}h${pad(m % 60)}`;
};
export const fmtEuro = (v: number) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(v);
export const NOMES_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];
