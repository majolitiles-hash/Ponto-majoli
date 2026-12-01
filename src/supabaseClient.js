import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !chave) {
  console.error("Faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (ver README).");
}

// A chave "anon" é pública por natureza: a segurança está nas políticas RLS da base de dados.
export const supabase = createClient(url ?? "http://localhost", chave ?? "sem-chave", {
  auth: { persistSession: true, autoRefreshToken: true },
});
