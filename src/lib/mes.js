import { supabase } from "../supabaseClient";
import { calcularMes } from "../../supabase/functions/_shared/calculo.ts";
import { carregarEntradaMes } from "../../supabase/functions/_shared/dados.ts";
import { hoje } from "./helpers";

/** Mesmo cálculo que vai para o PDF, feito no browser com os dados que a RLS deixa ver. */
export async function resumoDoMes(funcionario, mesIso) {
  const [ano, mes] = mesIso.split("-").map(Number);
  const entrada = await carregarEntradaMes(supabase, funcionario, ano, mes, hoje());
  return calcularMes(entrada);
}
