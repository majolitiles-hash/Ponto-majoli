import { lisboa } from "../../supabase/functions/_shared/calculo.ts";

export { fmtHoras, fmtEuro, fmtData, NOMES_MESES, ROTULO_ESTADO, CATEGORIAS_JUSTIFICACAO, lisboa } from "../../supabase/functions/_shared/calculo.ts";

export const hoje = () => lisboa(new Date()).data;
export const horaDe = (ts) => lisboa(ts).hora;
export const mesAtual = () => hoje().slice(0, 7);
export const mesAnterior = () => {
  const [a, m] = mesAtual().split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
};
export const fmtDataLonga = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};
export const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const mapaUrl = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;

export const C = {
  navy: "#1B3A6B",
  navyLight: "#2A5298",
  navyDark: "#122748",
  orange: "#F5A623",
  bg: "#F4F6FB",
  white: "#FFFFFF",
  gray: "#E8ECF4",
  grayMid: "#9AAAC4",
  text: "#1A2340",
  textLight: "#4A5878",
  green: "#16A34A",
  red: "#DC2626",
  yellow: "#D97706",
};

export const COR_ESTADO = {
  trabalhado: C.green,
  em_curso: C.navyLight,
  incompleto: C.red,
  falta_injustificada: C.red,
  justificacao_pendente: C.yellow,
  falta_justificada: C.textLight,
  ferias: C.navyLight,
  baixa: C.navyLight,
  ausencia: C.navyLight,
  feriado: C.grayMid,
  folga: C.grayMid,
  sem_registo: C.yellow,
  futuro: C.grayMid,
  fora_periodo: C.grayMid,
};
