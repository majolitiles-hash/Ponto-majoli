import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { ok, urlAssinado } from "../../lib/api";
import { C, CATEGORIAS_JUSTIFICACAO, fmtDataLonga } from "../../lib/helpers";
import { Aviso, Badge, Btn, Card, Titulo, useCarregar } from "../ui";

export default function Pedidos() {
  const [verTodas, setVerTodas] = useState(false);
  const [erro, setErro] = useState("");
  const { dados, recarregar } = useCarregar(async () => {
    let q = supabase.from("justificacoes").select("*, funcionarios(nome)").order("data", { ascending: false }).limit(100);
    if (!verTodas) q = q.eq("estado", "pendente");
    return ok(await q);
  }, [verTodas]);

  const decidir = async (j, aprovar) => {
    const nota = aprovar ? null : prompt("Motivo da rejeição (o trabalhador vai ver):") ?? null;
    if (!aprovar && nota === null) return;
    const { error } = await supabase.rpc("decidir_justificacao", { p_id: j.id, p_aprovar: aprovar, p_nota: nota });
    if (error) return setErro(error.message);
    recarregar();
  };

  const abrirAnexo = async (j) => {
    try {
      window.open(await urlAssinado("justificacoes", j.anexo_path), "_blank");
    } catch (e) {
      setErro(e.message);
    }
  };

  return (
    <>
      <Titulo
        extra={
          <Btn variante="neutro" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => setVerTodas(!verTodas)}>
            {verTodas ? "Só pendentes" : "Ver todas"}
          </Btn>
        }
      >
        Justificações {verTodas ? "" : "pendentes"}
      </Titulo>
      <Aviso>{erro}</Aviso>
      {dados?.length === 0 && <Card>Nada por decidir.</Card>}
      {dados?.map((j) => (
        <Card key={j.id}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <div>
              <b>{j.funcionarios?.nome}</b> · {fmtDataLonga(j.data)}
              <div style={{ fontSize: 13, color: C.textLight }}>{CATEGORIAS_JUSTIFICACAO[j.categoria]}</div>
            </div>
            <Badge cor={j.estado === "aprovada" ? C.green : j.estado === "rejeitada" ? C.red : C.yellow}>{j.estado}</Badge>
          </div>
          <p style={{ fontSize: 14, margin: "8px 0" }}>{j.texto}</p>
          {j.nota_decisao && <div style={{ fontSize: 12, color: C.textLight }}>Nota: {j.nota_decisao}</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {j.anexo_path && (
              <Btn variante="neutro" onClick={() => abrirAnexo(j)}>
                Ver anexo
              </Btn>
            )}
            {j.estado === "pendente" && (
              <>
                <Btn variante="sucesso" onClick={() => decidir(j, true)}>
                  Aprovar
                </Btn>
                <Btn variante="perigo" onClick={() => decidir(j, false)}>
                  Rejeitar
                </Btn>
              </>
            )}
          </div>
        </Card>
      ))}
    </>
  );
}
