import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { ok } from "../../lib/api";
import { C, fmtDataLonga, hoje } from "../../lib/helpers";
import { Aviso, Badge, Btn, Campo, Card, Titulo, inputStyle, useCarregar } from "../ui";

const TIPOS = { ferias: "Férias", baixa: "Baixa", outra: "Outra ausência" };

export default function Ausencias() {
  const [f, setF] = useState({ funcionario_id: "", tipo: "ferias", inicio: hoje(), fim: hoje(), notas: "" });
  const [erro, setErro] = useState("");
  const { dados: funcs } = useCarregar(async () => ok(await supabase.from("funcionarios").select("id, nome").eq("is_admin", false).eq("ativo", true).order("nome")), []);
  const { dados: lista, recarregar } = useCarregar(
    async () => ok(await supabase.from("ausencias").select("*, funcionarios(nome)").order("inicio", { ascending: false }).limit(60)),
    []
  );

  const guardar = async (e) => {
    e.preventDefault();
    setErro("");
    const { error } = await supabase.from("ausencias").insert({ ...f, notas: f.notas || null });
    if (error) return setErro(error.message);
    setF({ ...f, notas: "" });
    recarregar();
  };
  const apagar = async (a) => {
    if (!confirm(`Apagar ${TIPOS[a.tipo]} de ${a.funcionarios?.nome}?`)) return;
    const { error } = await supabase.from("ausencias").delete().eq("id", a.id);
    if (error) return setErro(error.message);
    recarregar();
  };

  return (
    <>
      <Titulo>Férias, baixas e ausências</Titulo>
      <Card>
        <form onSubmit={guardar}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
            <Campo rotulo="Trabalhador">
              <select style={inputStyle} value={f.funcionario_id} onChange={(e) => setF({ ...f, funcionario_id: e.target.value })} required>
                <option value="">—</option>
                {funcs?.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Tipo">
              <select style={inputStyle} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
                {Object.entries(TIPOS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="De">
              <input type="date" style={inputStyle} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value, fim: e.target.value > f.fim ? e.target.value : f.fim })} required />
            </Campo>
            <Campo rotulo="Até (inclusive)">
              <input type="date" style={inputStyle} value={f.fim} min={f.inicio} onChange={(e) => setF({ ...f, fim: e.target.value })} required />
            </Campo>
          </div>
          <Campo rotulo="Notas">
            <input style={inputStyle} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} />
          </Campo>
          <Aviso>{erro}</Aviso>
          <Btn type="submit">Marcar</Btn>
        </form>
      </Card>
      <Card style={{ padding: 0 }}>
        {lista?.map((a) => (
          <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: `1px solid ${C.gray}`, fontSize: 14 }}>
            <div>
              <b>{a.funcionarios?.nome}</b> <Badge cor={C.navyLight}>{TIPOS[a.tipo]}</Badge>
              <div style={{ fontSize: 12, color: C.textLight }}>
                {fmtDataLonga(a.inicio)} → {fmtDataLonga(a.fim)} {a.notas && `· ${a.notas}`}
              </div>
            </div>
            <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px", color: C.red }} onClick={() => apagar(a)}>
              Apagar
            </Btn>
          </div>
        ))}
        {lista?.length === 0 && <div style={{ padding: 14, color: C.textLight }}>Nada marcado.</div>}
      </Card>
    </>
  );
}
