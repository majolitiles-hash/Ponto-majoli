import { supabase } from "../supabaseClient";

export const DOMINIO = "ponto-majoli.local";
export const emailDe = (utilizador) => `${utilizador.trim().toLowerCase()}@${DOMINIO}`;

/** Lança erro legível em vez de devolver { error }. */
export const ok = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};

export async function chamarFuncao(nome, body) {
  const { data, error } = await supabase.functions.invoke(nome, { body });
  if (error) {
    let msg = error.message;
    try {
      const j = await error.context.json();
      msg = j.erro || msg;
    } catch {
      /* corpo não-JSON */
    }
    throw new Error(msg);
  }
  return data;
}

/** Posição única no momento da batida (nunca contínua). Devolve null se recusada/indisponível. */
export function posicaoAtual(timeoutMs = 12000) {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

export async function urlAssinado(bucket, caminho) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(caminho, 300);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
