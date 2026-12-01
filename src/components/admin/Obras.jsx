import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { ok, posicaoAtual } from "../../lib/api";
import { C, mapaUrl } from "../../lib/helpers";
import { Aviso, Badge, Btn, Campo, Card, Titulo, inputStyle, useCarregar } from "../ui";

export default function Obras() {
  const [f, setF] = useState({ nome: "", lat: "", lng: "", raio_m: 300 });
  const [erro, setErro] = useState("");
  const { dados: lista, recarregar } = useCarregar(async () => ok(await supabase.from("obras").select("*").order("ativa", { ascending: false }).order("nome")), []);

  const usarLocal = async () => {
    const p = await posicaoAtual();
    if (!p) return setErro("Não foi possível obter a localização deste aparelho.");
    setF({ ...f, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
  };
  const colar = (texto) => {
    const m = texto.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
    if (m) setF({ ...f, lat: m[1], lng: m[2] });
  };
  const guardar = async (e) => {
    e.preventDefault();
    setErro("");
    const { error } = await supabase.from("obras").insert({ nome: f.nome, lat: Number(f.lat), lng: Number(f.lng), raio_m: Number(f.raio_m) });
    if (error) return setErro(error.message);
    setF({ nome: "", lat: "", lng: "", raio_m: 300 });
    recarregar();
  };
  const alternar = async (o) => {
    const { error } = await supabase.from("obras").update({ ativa: !o.ativa }).eq("id", o.id);
    if (error) return setErro(error.message);
    recarregar();
  };

  return (
    <>
      <Titulo>Obras</Titulo>
      <Card>
        <p style={{ fontSize: 13, color: C.textLight, marginTop: 0 }}>
          Uma batida feita fora do raio de todas as obras ativas fica marcada para verificação (não é bloqueada). Para as coordenadas: no Google Maps, toque no local e copie os números (ex.: 38.7500, -9.1400), ou use a sua localização estando na obra.
        </p>
        <form onSubmit={guardar}>
          <Campo rotulo="Nome da obra">
            <input style={inputStyle} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required />
          </Campo>
          <Campo rotulo="Colar coordenadas do Google Maps (opcional)">
            <input style={inputStyle} placeholder="38.7500, -9.1400" onChange={(e) => colar(e.target.value)} />
          </Campo>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
            <Campo rotulo="Latitude">
              <input style={inputStyle} value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} required />
            </Campo>
            <Campo rotulo="Longitude">
              <input style={inputStyle} value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} required />
            </Campo>
            <Campo rotulo="Raio (m)">
              <input style={inputStyle} type="number" min="20" value={f.raio_m} onChange={(e) => setF({ ...f, raio_m: e.target.value })} required />
            </Campo>
          </div>
          <Aviso>{erro}</Aviso>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn type="submit">Adicionar obra</Btn>
            <Btn type="button" variante="neutro" onClick={usarLocal}>
              Usar a minha localização
            </Btn>
          </div>
        </form>
      </Card>
      <Card style={{ padding: 0 }}>
        {lista?.map((o) => (
          <div key={o.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderBottom: `1px solid ${C.gray}`, opacity: o.ativa ? 1 : 0.55 }}>
            <div>
              <b>{o.nome}</b> {!o.ativa && <Badge>inativa</Badge>}
              <div style={{ fontSize: 12, color: C.textLight }}>
                raio {o.raio_m} m ·{" "}
                <a href={mapaUrl(o.lat, o.lng)} target="_blank" rel="noreferrer">
                  ver no mapa
                </a>
              </div>
            </div>
            <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => alternar(o)}>
              {o.ativa ? "Desativar" : "Ativar"}
            </Btn>
          </div>
        ))}
        {lista?.length === 0 && <div style={{ padding: 14, color: C.red }}>Sem obras: todas as batidas vão ficar marcadas como suspeitas.</div>}
      </Card>
    </>
  );
}
