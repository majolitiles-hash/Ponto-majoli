// Encaminha /functions/v1/<nome> para o Deno local e o resto para o Supabase local (porta 54321).
import http from "node:http";
const portas = { "admin-funcionarios": 8001, alertas: 8002, fechamento: 8003 };
http.createServer((req, res) => {
  const m = req.url.match(/^\/functions\/v1\/([^/?]+)(.*)$/);
  const destino = m ? { port: portas[m[1]], path: "/" + (m[2] || "") } : { port: 54321, path: req.url };
  const p = http.request({ host: "127.0.0.1", port: destino.port, path: destino.path, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  p.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(p);
}).listen(54400, () => console.log("router :54400"));
