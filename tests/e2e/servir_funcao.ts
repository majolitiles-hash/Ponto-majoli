// Corre uma Edge Function com Deno local numa porta escolhida (para testes sem o contentor edge-runtime).
// Uso: PORT=8001 deno run -A tests/e2e/servir_funcao.ts supabase/functions/alertas/index.ts
const original = Deno.serve.bind(Deno);
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: any) => original({ port: Number(Deno.env.get("PORT")), onListen: () => {} }, h);
await import(new URL(Deno.args[0], `file://${Deno.cwd()}/`).href);
