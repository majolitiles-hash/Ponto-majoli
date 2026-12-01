import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { ok } from "../../lib/api";
import { resumoDoMes } from "../../lib/mes";
import { C, fmtDataLonga, fmtHoras, hoje, horaDe, mapaUrl, mesAtual } from "../../lib/helpers";
import { limitesDoMes } from "../../../supabase/functions/_shared/dados.ts";
import ResumoMes from "../ResumoMes";
import { Aviso, Btn, Campo, Card, SeletorMes, Titulo, inputStyle, useCarregar } from "../ui";

/** Converte data+hora de Lisboa num instante ISO (trata horário de verão). */
function instanteLisboa(data, hora) {
  const naive = new Date(`${data}T${hora}:00Z`);
  for (const off of [0, 60, -60, 120]) {
    const cand = new Date(naive.getTime() - off * 60000);
    const l = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(cand);
    const p = Object.fromEntries(l.map((x) => [x.type, x.value]));
    if (`${p.year}-${p.month}-${p.day}` === data && `${p.hour}:${p.minute}` === hora) return cand.toISOString();
  }
  return naive.toISOString();
}

function NovaBatida({ funcionarioId, substitui, onFeito, onCancelar }) {
  const [tipo, setTipo] = useState(substitui?.tipo ?? "saida");
  const [data, setData] = useState(substitui?.data ?? hoje());
  const [hora, setHora] = useState(substitui ? horaDe(substitui.ts) : "17:00");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const guardar = async (e) => {
    e.preventDefault();
    const { error } = await supabase.rpc("corrigir_batida", {
      p_funcionario: funcionarioId,
      p_tipo: tipo,
      p_ts: instanteLisboa(data, hora),
      p_motivo: motivo,
      p_substitui: substitui?.id ?? null,
    });
    if (error) return setErro(error.message);
    onFeito();
  };
  return (
    <Card style={{ border: `2px solid ${C.orange}` }}>
      <form onSubmit={guardar}>
        <Titulo>{substitui ? "Corrigir batida" : "Adicionar batida em falta"}</Titulo>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
          <Campo rotulo="Tipo">
            <select style={inputStyle} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="entrada">Entrada</option>
              <option value="saida">Saída</option>
            </select>
          </Campo>
          <Campo rotulo="Data">
            <input type="date" style={inputStyle} value={data} max={hoje()} onChange={(e) => setData(e.target.value)} required />
          </Campo>
          <Campo rotulo="Hora">
            <input type="time" style={inputStyle} value={hora} onChange={(e) => setHora(e.target.value)} required />
          </Campo>
        </div>
        <Campo rotulo="Motivo (obrigatório, fica registado)">
          <input style={inputStyle} value={motivo} onChange={(e) => setMotivo(e.target.value)} required placeholder="Ex.: esqueceu-se de bater a saída, confirmado pelo encarregado" />
        </Campo>
        <Aviso>{erro}</Aviso>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn type="submit">Guardar</Btn>
          <Btn type="button" variante="neutro" onClick={onCancelar}>
            Cancelar
          </Btn>
        </div>
      </form>
    </Card>
  );
}

export default function Registos() {
  const [funcId, setFuncId] = useState("");
  const [mes, setMes] = useState(mesAtual());
  const [form, setForm] = useState(null); // null | { substitui? }
  const [erro, setErro] = useState("");
  const { dados: funcs } = useCarregar(async () => ok(await supabase.from("funcionarios").select("id, nome, diaria, inicio_atividade").eq("is_admin", false).order("nome")), []);
  const func = funcs?.find((f) => f.id === funcId);

  const { dados, recarregar } = useCarregar(async () => {
    if (!func) return null;
    const { inicio, fim } = limitesDoMes(...mes.split("-").map(Number));
    const [batidas, anul, resumo] = await Promise.all([
      supabase.from("batidas").select("*").eq("funcionario_id", func.id).gte("data", inicio).lte("data", fim).order("ts"),
      supabase.from("anulacoes").select("*"),
      resumoDoMes(func, mes),
    ]);
    const anuladas = Object.fromEntries(ok(anul).map((a) => [a.batida_id, a]));
    return { batidas: ok(batidas), anuladas, resumo };
  }, [func?.id, mes]);

  const anular = async (b) => {
    const motivo = prompt("Motivo da anulação (fica registado):");
    if (!motivo) return;
    const { error } = await supabase.rpc("anular_batida", { p_batida: b.id, p_motivo: motivo });
    if (error) return setErro(error.message);
    recarregar();
  };

  const aprovarExtra = async (d) => {
    const v = prompt(`Minutos extra a pagar em ${fmtDataLonga(d.data)} (registados: ${d.minutosExtra}). 0 para não pagar:`, String(d.minutosExtra));
    if (v === null) return;
    const minutos = Math.max(0, Math.min(d.minutosExtra, parseInt(v, 10) || 0));
    const { error } = await supabase.from("extras_aprovadas").upsert({ funcionario_id: func.id, data: d.data, minutos });
    if (error) return setErro(error.message);
    recarregar();
  };

  return (
    <>
      <Titulo>Registos de ponto</Titulo>
      <Card>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select style={{ ...inputStyle, flex: 1, minWidth: 180 }} value={funcId} onChange={(e) => setFuncId(e.target.value)}>
            <option value="">— Escolha o trabalhador —</option>
            {funcs?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
          <SeletorMes valor={mes} onChange={setMes} />
          {func && (
            <Btn variante="destaque" onClick={() => setForm({})}>
              + Batida em falta
            </Btn>
          )}
        </div>
      </Card>
      <Aviso>{erro}</Aviso>
      {form && func && (
        <NovaBatida
          funcionarioId={func.id}
          substitui={form.substitui}
          onCancelar={() => setForm(null)}
          onFeito={() => {
            setForm(null);
            recarregar();
          }}
        />
      )}
      {dados && (
        <>
          <Titulo>Batidas ({dados.batidas.length})</Titulo>
          <Card style={{ padding: 0 }}>
            {dados.batidas.length === 0 && <div style={{ padding: 14, color: C.textLight }}>Sem batidas neste mês.</div>}
            {dados.batidas.map((b) => {
              const anulada = dados.anuladas[b.id];
              return (
                <div key={b.id} style={{ padding: "10px 14px", borderBottom: `1px solid ${C.gray}`, fontSize: 13, opacity: anulada ? 0.55 : 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                    <div style={{ textDecoration: anulada ? "line-through" : "none" }}>
                      <b>{fmtDataLonga(b.data)}</b> · {b.tipo === "entrada" ? "Entrada" : "Saída"} <b>{horaDe(b.ts)}</b>
                      {b.origem !== "app" && <span style={{ color: C.yellow }}> · {b.origem === "admin" ? "correção" : "importada"}</span>}
                    </div>
                    {!anulada && (
                      <div style={{ display: "flex", gap: 6 }}>
                        <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setForm({ substitui: b })}>
                          Corrigir
                        </Btn>
                        <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px", color: C.red }} onClick={() => anular(b)}>
                          Anular
                        </Btn>
                      </div>
                    )}
                  </div>
                  {b.suspeita && (
                    <div style={{ color: C.red }}>
                      ⚠ {b.motivo_suspeita}{" "}
                      {b.lat != null && (
                        <a href={mapaUrl(b.lat, b.lng)} target="_blank" rel="noreferrer">
                          mapa
                        </a>
                      )}
                    </div>
                  )}
                  {b.motivo && <div style={{ color: C.textLight }}>Motivo: {b.motivo}</div>}
                  {anulada && <div style={{ color: C.textLight }}>Anulada: {anulada.motivo}</div>}
                </div>
              );
            })}
          </Card>
          <Titulo>Resumo do mês</Titulo>
          <ResumoMes
            resumo={dados.resumo}
            acaoDia={(d) =>
              d.minutosExtra > 0 && (
                <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => aprovarExtra(d)}>
                  Extra: {fmtHoras(d.minutosExtraAprovados)}
                </Btn>
              )
            }
          />
        </>
      )}
    </>
  );
}
