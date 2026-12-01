import { supabase } from "../../supabaseClient";
import { ok } from "../../lib/api";
import { C, fmtDataLonga, hoje, horaDe, mapaUrl } from "../../lib/helpers";
import { Aviso, Badge, Btn, Card, Titulo, useCarregar } from "../ui";

export default function Hoje() {
  const dia = hoje();
  const { dados, erro, recarregar } = useCarregar(async () => {
    const [funcs, batidas, ausencias, feriado] = await Promise.all([
      supabase.from("funcionarios").select("id, nome, funcao").eq("ativo", true).eq("is_admin", false).order("nome"),
      supabase.from("batidas_efetivas").select("*").eq("data", dia).order("ts"),
      supabase.from("ausencias").select("funcionario_id, tipo").lte("inicio", dia).gte("fim", dia),
      supabase.from("feriados").select("nome").eq("data", dia).maybeSingle(),
    ]);
    return { funcs: ok(funcs), batidas: ok(batidas), ausencias: ok(ausencias), feriado: ok(feriado) };
  }, [dia]);

  if (erro) return <Aviso>{erro}</Aviso>;
  if (!dados) return null;
  const suspeitas = dados.batidas.filter((b) => b.suspeita);
  const nomes = Object.fromEntries(dados.funcs.map((f) => [f.id, f.nome]));

  return (
    <>
      <Titulo extra={<Btn variante="neutro" onClick={recarregar} style={{ fontSize: 12, padding: "6px 10px" }}>Atualizar</Btn>}>
        Hoje, {fmtDataLonga(dia)} {dados.feriado && <Badge>{dados.feriado.nome}</Badge>}
      </Titulo>
      <Card style={{ padding: 0 }}>
        {dados.funcs.map((f) => {
          const bs = dados.batidas.filter((b) => b.funcionario_id === f.id);
          const aus = dados.ausencias.find((a) => a.funcionario_id === f.id);
          const ultima = bs[bs.length - 1];
          let estado = <Badge cor={C.yellow}>Sem registo</Badge>;
          if (aus) estado = <Badge cor={C.navyLight}>{aus.tipo === "ferias" ? "Férias" : aus.tipo === "baixa" ? "Baixa" : "Ausente"}</Badge>;
          else if (ultima?.tipo === "entrada") estado = <Badge cor={C.green}>A trabalhar</Badge>;
          else if (ultima) estado = <Badge cor={C.grayMid}>Saiu</Badge>;
          return (
            <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderBottom: `1px solid ${C.gray}`, gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700 }}>{f.nome}</div>
                <div style={{ fontSize: 12, color: C.textLight }}>
                  {bs.map((b) => `${b.tipo === "entrada" ? "E" : "S"} ${horaDe(b.ts)}${b.suspeita ? " ⚠" : ""}`).join(" · ") || f.funcao}
                </div>
              </div>
              {estado}
            </div>
          );
        })}
        {dados.funcs.length === 0 && <div style={{ padding: 14, color: C.textLight }}>Ainda não há trabalhadores. Crie-os na aba Equipa.</div>}
      </Card>

      {suspeitas.length > 0 && (
        <>
          <Titulo>Batidas a verificar</Titulo>
          <Card style={{ padding: 0 }}>
            {suspeitas.map((b) => (
              <div key={b.id} style={{ padding: "10px 14px", borderBottom: `1px solid ${C.gray}`, fontSize: 13 }}>
                <b>{nomes[b.funcionario_id] ?? "—"}</b> · {b.tipo} às {horaDe(b.ts)}
                <div style={{ color: C.red }}>
                  {b.motivo_suspeita}
                  {b.lat != null && (
                    <>
                      {" · "}
                      <a href={mapaUrl(b.lat, b.lng)} target="_blank" rel="noreferrer">
                        ver no mapa
                      </a>
                    </>
                  )}
                </div>
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
