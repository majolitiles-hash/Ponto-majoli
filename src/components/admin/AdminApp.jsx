import { useState } from "react";
import { C } from "../../lib/helpers";
import { Abas, Cabecalho } from "../ui";
import Hoje from "./Hoje";
import Registos from "./Registos";
import Pedidos from "./Pedidos";
import Ausencias from "./Ausencias";
import Equipa from "./Equipa";
import Obras from "./Obras";
import Fecho from "./Fecho";
import Definicoes from "./Definicoes";

const ABAS = [
  ["hoje", "Hoje"],
  ["registos", "Registos"],
  ["pedidos", "Justificações"],
  ["ausencias", "Férias/Baixas"],
  ["fecho", "Fecho do mês"],
  ["equipa", "Equipa"],
  ["obras", "Obras"],
  ["definicoes", "Definições"],
];

export default function AdminApp({ perfil, onSair }) {
  const [aba, setAba] = useState("hoje");
  const Comp = { hoje: Hoje, registos: Registos, pedidos: Pedidos, ausencias: Ausencias, equipa: Equipa, obras: Obras, fecho: Fecho, definicoes: Definicoes }[aba];
  return (
    <div style={{ minHeight: "100vh", background: C.bg }}>
      <Cabecalho nome={perfil.nome} subtitulo="Administração" onSair={onSair} />
      <Abas abas={ABAS} ativa={aba} onChange={setAba} />
      <div style={{ maxWidth: 900, margin: "0 auto", padding: 16 }}>
        <Comp perfil={perfil} />
      </div>
    </div>
  );
}
