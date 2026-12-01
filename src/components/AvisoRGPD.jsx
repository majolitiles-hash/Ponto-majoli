import { useState } from "react";
import { supabase } from "../supabaseClient";
import { C } from "../lib/helpers";
import { Aviso, Btn, Card } from "./ui";

export default function AvisoRGPD({ perfil, onAceite, onSair }) {
  const [erro, setErro] = useState("");
  const aceitar = async () => {
    const { error } = await supabase.rpc("aceitar_aviso_rgpd");
    if (error) return setErro(error.message);
    onAceite();
  };
  return (
    <div style={{ minHeight: "100vh", background: C.bg, padding: 16 }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <Card>
          <h1 style={{ fontSize: 18, color: C.navy, marginTop: 0 }}>Aviso de privacidade</h1>
          <p style={{ fontSize: 14, color: C.text, lineHeight: 1.5 }}>Olá {perfil.nome.split(" ")[0]}. Antes de começar, saiba que dados este app guarda e porquê:</p>
          <ul style={{ fontSize: 14, color: C.text, lineHeight: 1.6, paddingLeft: 18 }}>
            <li>
              <b>Hora de entrada e saída</b>: registo obrigatório dos tempos de trabalho (art. 202.º do Código do Trabalho). Guardado durante 5 anos.
            </li>
            <li>
              <b>Localização</b>: recolhida <b>apenas no momento em que bate o ponto</b>, para confirmar que está numa obra. Nunca é seguida a sua posição de forma contínua nem usada para avaliar o seu desempenho.
            </li>
            <li>
              <b>Telefone</b>: para receber lembretes de ponto e o resumo mensal em PDF por WhatsApp.
            </li>
            <li>
              <b>Justificações e anexos</b> que decidir enviar.
            </li>
          </ul>
          <p style={{ fontSize: 13, color: C.textLight, lineHeight: 1.5 }}>
            Responsável pelo tratamento: Majoli Tiles. Pode pedir acesso, retificação ou informação sobre os seus dados ao responsável. Se recusar a localização no telemóvel, o ponto é registado na mesma, mas fica marcado para verificação.
          </p>
          <Aviso>{erro}</Aviso>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn variante="destaque" onClick={aceitar} style={{ flex: 1 }}>
              Li e compreendi
            </Btn>
            <Btn variante="neutro" onClick={onSair}>
              Sair
            </Btn>
          </div>
        </Card>
      </div>
    </div>
  );
}
