import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { ok } from "../../lib/api";
import { C } from "../../lib/helpers";
import { Aviso, Badge, Btn, Campo, Card, Titulo, inputStyle, useCarregar } from "../ui";

export default function Definicoes() {
  const { dados: cfg, recarregar } = useCarregar(async () => ok(await supabase.from("config").select("*").eq("id", 1).single()), []);
  const { dados: msgs } = useCarregar(async () => ok(await supabase.from("mensagens").select("*, funcionarios(nome)").order("criado_em", { ascending: false }).limit(30)), []);
  const [f, setF] = useState(null);
  const [erro, setErro] = useState("");
  const [okMsg, setOkMsg] = useState("");
  useEffect(() => {
    if (cfg) setF({ ...cfg, hora_inicio: cfg.hora_inicio.slice(0, 5), hora_fim: cfg.hora_fim.slice(0, 5), alerta_entrada: cfg.alerta_entrada.slice(0, 5), alerta_saida: cfg.alerta_saida.slice(0, 5) });
  }, [cfg]);
  if (!f) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const guardar = async (e) => {
    e.preventDefault();
    setErro("");
    setOkMsg("");
    if (f.whatsapp_modo === "real" && cfg.whatsapp_modo !== "real" && !confirm("Ativar envio REAL de WhatsApp? Só funciona depois de a Meta aprovar a conta e os modelos.")) return;
    const { error } = await supabase
      .from("config")
      .update({
        hora_inicio: f.hora_inicio,
        hora_fim: f.hora_fim,
        almoco_min: Number(f.almoco_min),
        tolerancia_min: Number(f.tolerancia_min),
        alerta_entrada: f.alerta_entrada,
        alerta_saida: f.alerta_saida,
        multiplicador_extra: Number(f.multiplicador_extra),
        whatsapp_modo: f.whatsapp_modo,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    if (error) return setErro(error.message);
    const mudouFeriado = f.feriado_municipal_mes !== cfg.feriado_municipal_mes || f.feriado_municipal_dia !== cfg.feriado_municipal_dia || f.feriado_municipal_nome !== cfg.feriado_municipal_nome;
    if (mudouFeriado) {
      const { error: e2 } = await supabase.rpc("atualizar_feriado_municipal", {
        p_mes: f.feriado_municipal_mes ? Number(f.feriado_municipal_mes) : null,
        p_dia: f.feriado_municipal_dia ? Number(f.feriado_municipal_dia) : null,
        p_nome: f.feriado_municipal_nome || null,
      });
      if (e2) return setErro(e2.message);
    }
    setOkMsg("Guardado.");
    recarregar();
  };

  const grelha = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 };
  return (
    <>
      <Titulo>Definições</Titulo>
      <Card>
        <form onSubmit={guardar}>
          <div style={grelha}>
            <Campo rotulo="Início do dia">
              <input type="time" style={inputStyle} value={f.hora_inicio} onChange={set("hora_inicio")} />
            </Campo>
            <Campo rotulo="Fim do dia">
              <input type="time" style={inputStyle} value={f.hora_fim} onChange={set("hora_fim")} />
            </Campo>
            <Campo rotulo="Almoço (min)">
              <input type="number" style={inputStyle} value={f.almoco_min} onChange={set("almoco_min")} />
            </Campo>
            <Campo rotulo="Tolerância atraso (min)">
              <input type="number" style={inputStyle} value={f.tolerancia_min} onChange={set("tolerancia_min")} />
            </Campo>
            <Campo rotulo="Alerta sem entrada às">
              <input type="time" style={inputStyle} value={f.alerta_entrada} onChange={set("alerta_entrada")} />
            </Campo>
            <Campo rotulo="Alerta sem saída às">
              <input type="time" style={inputStyle} value={f.alerta_saida} onChange={set("alerta_saida")} />
            </Campo>
            <Campo rotulo="Multiplicador hora extra">
              <input type="number" step="0.05" style={inputStyle} value={f.multiplicador_extra} onChange={set("multiplicador_extra")} />
            </Campo>
            <Campo rotulo="WhatsApp">
              <select style={inputStyle} value={f.whatsapp_modo} onChange={set("whatsapp_modo")}>
                <option value="simulado">Simulado (não envia)</option>
                <option value="real">Real (API da Meta)</option>
              </select>
            </Campo>
          </div>
          <Titulo>Feriado municipal</Titulo>
          <div style={grelha}>
            <Campo rotulo="Dia">
              <input type="number" min="1" max="31" style={inputStyle} value={f.feriado_municipal_dia ?? ""} onChange={set("feriado_municipal_dia")} />
            </Campo>
            <Campo rotulo="Mês">
              <input type="number" min="1" max="12" style={inputStyle} value={f.feriado_municipal_mes ?? ""} onChange={set("feriado_municipal_mes")} />
            </Campo>
            <Campo rotulo="Nome">
              <input style={inputStyle} value={f.feriado_municipal_nome ?? ""} onChange={set("feriado_municipal_nome")} placeholder="ex.: Santo António" />
            </Campo>
          </div>
          <Aviso>{erro}</Aviso>
          <Aviso tipo="ok">{okMsg}</Aviso>
          <Btn type="submit">Guardar</Btn>
        </form>
      </Card>
      <Titulo>Últimas mensagens WhatsApp</Titulo>
      <Card style={{ padding: 0 }}>
        {msgs?.length === 0 && <div style={{ padding: 14, color: C.textLight }}>Nenhuma ainda.</div>}
        {msgs?.map((m) => (
          <div key={m.id} style={{ padding: "8px 14px", borderBottom: `1px solid ${C.gray}`, fontSize: 13 }}>
            <b>{m.funcionarios?.nome}</b> · {m.tipo.replace("_", " ")} · {m.referencia}{" "}
            <Badge cor={m.estado === "erro" ? C.red : m.estado === "enviada" ? C.green : C.grayMid}>{m.estado}</Badge>
            {m.estado === "erro" && <div style={{ color: C.red, fontSize: 11, wordBreak: "break-word" }}>{JSON.stringify(m.resposta)}</div>}
          </div>
        ))}
      </Card>
    </>
  );
}
