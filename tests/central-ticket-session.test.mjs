// Execute com Node 22.15+ após npm ci: node --test tests/central-ticket-session.test.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { afterEach, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const require = createRequire(import.meta.url);
const { NextRequest } = require("next/server");
const serverModules = new Map([
  ["next/server", pathToFileURL(require.resolve("next/server")).href],
  ["server-only", pathToFileURL(require.resolve("next/dist/compiled/server-only/empty")).href],
]);
// Reproduz a resolução dos módulos de servidor e do alias do Next no node:test.
registerHooks({
  resolve(id, context, next) {
    if (id.startsWith("@/")) id = new URL(id.slice(2) + ".ts", root).href;
    return next(serverModules.get(id) ?? id, context);
  },
  load(url, context, next) {
    if (!url.startsWith(root.href) || !url.endsWith(".ts")) return next(url, context);
    const source = ts.transpile(readFileSync(new URL(url), "utf8"), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
    return { format: "module", source, shortCircuit: true };
  },
});

const entry = await import("../app/api/central-suporte/hub-session/route.ts");
const queue = await import("../app/api/central-suporte/route.ts");
const admin = await import("../app/api/central-suporte/administracao/route.ts");
const integration = await import("../app/api/hub/integrations/route.ts");
const nativeEntry = await import("../app/api/central-suporte/mentoria-entry/route.ts");
const appEntry = await import("../app/api/hub/entrada/route.ts");
const appCallback = await import("../app/api/hub/retorno/route.ts");
const appSession = await import("../app/api/hub/sessao/route.ts");
const { openEmbeddedMentoriaSupport } = await import("../utils/mentoriaCentralEntry.ts");
const { proxy } = await import("../proxy.ts");
const { centralHubHandoff } = await import("../utils/centralHubHandoff.ts");
const hub = "https://cc-one-hub-git-work-ceo-hub-access-20261203-cczone.vercel.app";
const productionHub = "https://cc-one-hub.vercel.app";
const productionApp = "https://www.ceoclubmentoria.app.br";
const central = "https://central.example.test";
const db = "https://db.example.invalid";
const path = "/api/central-suporte";
const token = Buffer.alloc(32, 1).toString("base64url");
const local = Buffer.alloc(32, 2).toString("base64url");
const cookie = "__Host-central-hub=" + local;
const userId = "aaaa0000-0000-4000-8000-000000000001";
const ticketId = "cccc0000-0000-4000-8000-000000000003";
const other = "bbbb0000-0000-4000-8000-000000000002";
const actor = { userId, role: "support" };
const expiresAt = new Date(Date.now() + 1_800_000).toISOString();
const hash = (value) => createHash("sha256").update(value).digest("hex");

test("a entrada da Mentoria emite um código ligado à sessão Auth verificada e a um destino conhecido", async () => {
  const production = "https://cc-one-hub.vercel.app";
  const expiry = Math.floor(Date.now() / 1000) + 7200;
  const claims = Buffer.from(JSON.stringify({ sub:userId, session_id:other, exp:expiry })).toString("base64url");
  const headers = { origin:central, authorization:"Bearer e30." + claims + ".fixture", "content-type":"application/json" };
  const body = { hub:production, challenge:hash(token), userId:other };
  const submit = (input, requestHeaders = headers) => nativeEntry.POST(new NextRequest(central + path + "/mentoria-entry", {
    method:"POST", headers:requestHeaders, body:JSON.stringify(input)
  }));
  assert.equal((await submit({ ...body, hub:"https://malicious.example" })).status, 400);
  assert.equal((await submit(body, {...headers, origin:"https://elsewhere.example"})).status, 403);
  routes.set("GET /auth/v1/user", { id:userId });
  routes.set("GET profiles", { role:"financeiro", status:"ativo", acesso_suporte:true, excluido_em:null });
  routes.set("POST rpc/mentoria_hub_session_allowed", true);
  routes.set("POST rpc/hub_issue_mentoria_requester_entry", null);
  const response = await submit(body);
  assert.equal(response.status, 200);
  const result = await response.json();
  const url = new URL(result.url);
  assert.equal(url.origin, production);
  assert.equal(url.pathname, "/suporte/");
  assert.equal(url.search, "");
  assert.match(url.hash, /^#mentoria=[a-zA-Z0-9_-]{43}$/);
  assert.deepEqual(calls.at(-1).body, {
    p_native_session:other, p_subject:userId, p_native_expiry:new Date(expiry * 1000).toISOString(),
    p_code_hash:hash(url.hash.slice("#mentoria=".length)), p_state_hash:hash(token),
  });
});

test("o Hub abre uma sessão nativa vinculada sem mostrar senha ou credenciais no endereço", async () => {
  const start = appEntry.GET(new NextRequest(productionApp + "/api/hub/entrada"));
  const authorize = new URL(start.headers.get("location"));
  const pkce = start.cookies.get("__Host-mentoria-hub-pkce").value;
  const [state, verifier] = pkce.split(".");
  assert.equal(start.status, 303);
  assert.equal(authorize.origin, productionHub);
  assert.equal(authorize.searchParams.get("app"), "mentoria");
  assert.equal(authorize.searchParams.get("state"), state);
  assert.equal(authorize.searchParams.get("challenge"), createHash("sha256").update(verifier).digest("base64url"));
  assert.match(start.headers.get("set-cookie"), /Secure; HttpOnly; SameSite=lax/i);

  const callback = (returnedState) => new NextRequest(productionApp + "/api/hub/retorno?" + new URLSearchParams({
    code: local, state: returnedState,
  }), { headers: { cookie: "__Host-mentoria-hub-pkce=" + pkce } });

  const invalid = await appCallback.GET(callback(token));
  assert.equal(invalid.headers.get("location"), productionApp + "/entrada-hub?erro=1");
  assert.equal(calls.length, 0);

  const profile = { id: userId, email: "fixture@example.invalid", role: "mentorado" };
  const otp = "a".repeat(56);
  routes.set("POST /api/hub", { token, grant: { app: "mentoria", subject: userId } });
  routes.set("POST rpc/mentoria_hub_subject", profile);
  routes.set("POST /auth/v1/admin/generate_link", { ...profile, hashed_token: otp, verification_type: "magiclink" });

  const valid = await appCallback.GET(callback(state));
  const handoff = valid.cookies.get("__Host-mentoria-hub-entrada").value;
  assert.equal(valid.headers.get("location"), productionApp + "/entrada-hub");
  assert.equal(valid.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(calls[0].body, { app: "mentoria", code: local, verifier });
  assert.equal(calls[0].params.get("action"), "exchange");
  assert.equal(calls[0].authorization, "Bearer fixture-vercel-oidc");
  assert.deepEqual(calls[1].body, { p_hub_token_hash: hash(token) });
  assert.equal(calls[2].body.email, profile.email);

  const post = (origin, value) => appSession.POST(new NextRequest(productionApp + "/api/hub/sessao", {
    method: "POST",
    headers: { origin, cookie: "__Host-mentoria-hub-entrada=" + value, "content-type": "application/json" },
    body: "{}",
  }));
  assert.equal((await post("https://elsewhere.example", handoff)).status, 403);
  assert.equal((await post(productionApp, handoff + "i")).status, 401);
  assert.equal(calls.length, 3);

  const jwt = "e30." + Buffer.from(JSON.stringify({ sub: userId, session_id: other })).toString("base64url") + ".fixture";
  routes.set("POST /auth/v1/verify", { access_token: jwt, refresh_token: "fixture-refresh", expires_in: 3600, user: profile });
  routes.set("POST rpc/mentoria_bind_hub_session", true);
  const signedIn = await post(productionApp, handoff);
  assert.equal(signedIn.status, 200);
  assert.deepEqual(await signedIn.json(), { access_token: jwt, refresh_token: "fixture-refresh" });
  assert.equal(signedIn.cookies.get("__Host-mentoria-hub-entrada").maxAge, 0);
  assert.deepEqual(calls.slice(3).map(({ key }) => key), ["POST /auth/v1/verify", "POST rpc/mentoria_bind_hub_session"]);
  assert.equal(calls.at(-2).body.type, "email");
  assert.equal(calls.at(-2).body.token_hash, otp);
  assert.deepEqual(calls.at(-1).body, { p_hub_token_hash: hash(token), p_subject: userId, p_native_session: other });

  routes.set("POST /auth/v1/verify", Response.json({ code: "otp_expired" }, { status: 403 }));
  assert.equal((await post(productionApp, handoff)).status, 401);
});

test("a entrada incorporada isola o PKCE e a transferência de sessão no Hub", async () => {
  const start = appEntry.GET(new NextRequest(productionApp + "/api/hub/entrada?embed=1"));
  const pkce = start.cookies.get("__Host-mentoria-hub-embed-pkce").value;
  const [state, verifier] = pkce.split(".");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const bootstrap = await start.text();
  const nonce = /nonce="([^"]+)"/.exec(bootstrap)?.[1];
  assert.equal(start.status, 200);
  assert.equal(start.cookies.get("__Host-mentoria-hub-pkce"), undefined);
  assert.match(start.headers.get("set-cookie"), /Secure; HttpOnly; SameSite=none; Partitioned/i);
  assert.ok(nonce && start.headers.get("content-security-policy").includes(`'nonce-${nonce}'`));
  assert.ok(start.headers.get("content-security-policy").includes("frame-ancestors " + productionHub));
  assert.ok(bootstrap.includes(JSON.stringify({ type: "ceo-club-hub:authorize", state, challenge })));
  assert.ok(bootstrap.includes(JSON.stringify(productionHub)));
  assert.ok(!bootstrap.includes(verifier));

  const callbackUrl = productionApp + "/api/hub/retorno?" + new URLSearchParams({ code: local, state, embed: "1" });
  const callback = name => appCallback.GET(new NextRequest(callbackUrl, {
    headers: { cookie: name + "=" + pkce },
  }));
  const invalid = await callback("__Host-mentoria-hub-pkce");
  assert.equal(invalid.headers.get("location"), productionApp + "/entrada-hub?embed=1&erro=1");
  assert.equal(calls.length, 0);

  const profile = { id: userId, email: "fixture@example.invalid", role: "mentorado" };
  routes.set("POST /api/hub", { token, grant: { app: "mentoria", subject: userId } });
  routes.set("POST rpc/mentoria_hub_subject", profile);
  routes.set("POST /auth/v1/admin/generate_link", { ...profile, hashed_token: "a".repeat(56), verification_type: "magiclink" });
  const valid = await callback("__Host-mentoria-hub-embed-pkce");
  assert.equal(valid.headers.get("location"), productionApp + "/entrada-hub?embed=1");
  assert.equal(valid.cookies.get("__Host-mentoria-hub-embed-pkce").maxAge, 0);
  const handoff = valid.cookies.get("__Host-mentoria-hub-embed-entrada");
  assert.equal(handoff.partitioned, true);
  assert.equal(handoff.sameSite, "none");

  const post = (name, origin = productionApp) => appSession.POST(new NextRequest(productionApp + "/api/hub/sessao?embed=1", {
    method: "POST",
    headers: { origin, cookie: name + "=" + handoff.value, "content-type": "application/json" },
    body: "{}",
  }));
  assert.equal((await post("__Host-mentoria-hub-entrada")).status, 401);
  assert.equal((await post("__Host-mentoria-hub-embed-entrada", "https://elsewhere.example")).status, 403);

  const jwt = "e30." + Buffer.from(JSON.stringify({ sub: userId, session_id: other })).toString("base64url") + ".fixture";
  routes.set("POST /auth/v1/verify", { access_token: jwt, refresh_token: "fixture-refresh", expires_in: 3600, user: profile });
  routes.set("POST rpc/mentoria_bind_hub_session", true);
  const signedIn = await post("__Host-mentoria-hub-embed-entrada");
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.cookies.get("__Host-mentoria-hub-embed-entrada").maxAge, 0);
  assert.equal(signedIn.cookies.get("__Host-mentoria-hub-embed-entrada").partitioned, true);
  assert.deepEqual(await signedIn.json(), { access_token: jwt, refresh_token: "fixture-refresh" });

  routes.set("POST rpc/mentoria_bind_hub_session", false);
  routes.set("POST /auth/v1/logout", new Response(null, { status: 204 }));
  const revoked = await post("__Host-mentoria-hub-embed-entrada");
  assert.equal(revoked.status, 401);
  assert.deepEqual(await revoked.json(), { error: "A sessão expirou. Abra a Mentoria novamente pelo CEO Club Hub." });
  assert.equal(calls.at(-1).key, "POST /auth/v1/logout");
  assert.equal(revoked.cookies.get("__Host-mentoria-hub-embed-entrada").maxAge, 0);
});

test("a Central incorpora a identidade nativa somente a pedido da janela oficial do Hub", async t => {
  const messages = [];
  const frame = new EventTarget();
  const parent = { postMessage: (...message) => messages.push(message) };
  frame.parent = parent;
  globalThis.window = frame;
  t.after(() => { delete globalThis.window; });
  const fetchCentral = t.mock.method(globalThis, "fetch", async (_path, init) => {
    assert.equal(init.headers.Authorization, "Bearer native-fixture");
    assert.deepEqual(JSON.parse(init.body), { challenge: "a".repeat(64), hub: productionHub });
    return Response.json({ url: productionHub + "/suporte/#mentoria=" + local });
  });
  const operation = openEmbeddedMentoriaSupport("native-fixture");
  const challenge = (origin, source) => frame.dispatchEvent(Object.assign(new Event("message"), {
    origin, source, data: { type: "ceo-club-hub:mentoria-support-challenge", challenge: "a".repeat(64) },
  }));
  challenge("https://elsewhere.example", parent);
  challenge(productionHub, {});
  assert.equal(fetchCentral.mock.callCount(), 0);
  challenge(productionHub, parent);
  challenge(productionHub, parent);
  await operation;
  assert.equal(fetchCentral.mock.callCount(), 1);
  assert.deepEqual(messages, [
    [{ type: "ceo-club-hub:mentoria-support" }, productionHub],
    [{ type: "ceo-club-hub:mentoria-support-code", code: local }, productionHub],
  ]);
});

test("os endereços antigos redirecionam ao Hub quando o corte foi ativado", async () => {
  const request = new NextRequest(productionApp + "/login?retorno=https://elsewhere.example");
  routes.set("POST rpc/mentoria_hub_only", false);
  assert.equal((await proxy(request)).headers.get("x-middleware-next"), "1");
  routes.set("POST rpc/mentoria_hub_only", true);
  const response = await proxy(request);
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("location"), productionHub + "/espaco/");
  assert.equal((await proxy(new NextRequest(productionApp + "/api/auth/redefinicao-senha", { method: "POST" }))).status, 403);
});

test("endereços antigos levam todos os perfis à Central do Hub e preservam só o contexto permitido", async () => {
  const production = "https://cc-one-hub.vercel.app";
  const input = new URL(central + "/central-suporte?" + new URLSearchParams({
    aba: "aprovacoes", ticket: ticketId, sistema: "mentoria", unidade: "mentoria",
    categoria: "senha", usuario: "login@example.test", next: "https://example.test",
  }));
  const { GET: centralPage } = await import("../app/central-suporte/[[...path]]/route.ts");
  const { GET: suportePage } = await import("../app/suporte/[[...path]]/route.ts");
  const response = centralPage(new Request(input));
  assert.equal(response.status, 307);
  const url = new URL(response.headers.get("Location"));
  assert.equal(url.origin + url.pathname, production + "/suporte/");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    aba: "aprovacoes", ticket: ticketId, sistema: "mentoria", unidade: "mentoria", categoria: "alteracao_senha",
  });
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");

  const cases = [
    ["/central-suporte?aba=integracoes&sistema=cc-one", { aba: "integracoes", sistema: "central" }],
    ["/central-suporte?aba=integracoes&sistema=lyrva", { aba: "integracoes", sistema: "lyvra" }],
    ["/central-suporte?aba=operacoes&sistema=mentoria&visao=biblioteca", { aba: "operacoes", sistema: "mentoria", visao: "biblioteca" }],
    ["/central-suporte?sistema=mentoria&novo=1", { novo: "1", sistema: "mentoria" }],
    ["/central-suporte?ticket=" + ticketId, { ticket: ticketId, aba: "chamados" }],
    ["/central-suporte?ticket=" + ticketId + "&ticket=" + other, { aba: "chamados" }],
    ["/central-suporte?aba=acessos", { aba: "pedidos-de-acesso" }],
    ["/central-suporte?aba=gerenciar-acessos&sistema=mentoria&ticket=" + ticketId, { aba: "gerenciar-acessos", sistema: "mentoria", ticket: ticketId }],
    ["/central-suporte/emitir-codigo?ticket=" + ticketId, { ticket: ticketId, aba: "gerenciar-acessos", sistema: "mentoria" }],
    ["/suporte/reset-senha?ticket=" + ticketId, { ticket: ticketId, aba: "gerenciar-acessos", sistema: "mentoria" }],
    ["/suporte/biblioteca", { aba: "operacoes", sistema: "mentoria", visao: "biblioteca" }],
    ["/suporte/financeiro", { aba: "operacoes", sistema: "mentoria", visao: "financeiro" }],
    ["/suporte/logs", { aba: "operacoes", sistema: "mentoria", visao: "historico" }],
    ["/suporte/", { aba: "chamados" }],
    ["/suporte/usuarios/../../suporte/desconhecido?ticket=inválido", { aba: "chamados" }],
    ["/suporte/mentorados", { aba: "gerenciar-acessos", sistema: "mentoria" }],
    ["/suporte/qualquer/caminho", { aba: "chamados" }],
  ];
  for (const [path, expected] of cases) {
    const request = new Request(central + path);
    const handler = path.startsWith("/suporte/") ? suportePage : centralPage;
    const redirected = handler(request);
    assert.equal(redirected.status, 307, path);
    const destination = new URL(redirected.headers.get("Location"));
    assert.equal(destination.origin + destination.pathname, production + "/suporte/", path);
    assert.deepEqual(Object.fromEntries(destination.searchParams), expected, path);
  }
  assert.equal(centralHubHandoff(new URL(central + "/suporte/conta?next=https://example.test")), "/mentor/conta");
});

Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: db,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-public",
  SUPABASE_SECRET_KEY: "fixture-private",
  VERCEL_OIDC_TOKEN: "fixture-vercel-oidc",
});
let routes, calls, unexpected;
beforeEach((t) => {
  routes = new Map();
  calls = [];
  unexpected = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const resource = url.pathname.replace(/^\/rest\/v1\//, "");
    const key = req.method + " " + resource;
    if (![db, productionHub].includes(url.origin) || !routes.has(key)) {
      unexpected.push([req.method, req.url]);
      return Response.json({ code: "fixture", message: "Unexpected database call" }, { status: 500 });
    }
    const raw = await req.text();
    calls.push({ key, params: url.searchParams, body: raw ? JSON.parse(raw) : null, authorization: req.headers.get("authorization") });
    const result = routes.get(key);
    return result instanceof Response ? result.clone() : Response.json(result);
  });
});
afterEach(() => assert.deepEqual(unexpected, []));

const exchangeKey = "POST rpc/hub_exchange_central_ticket_entry";
const resolveKey = "POST rpc/hub_resolve_central_ticket_session";
const profileKey = "POST rpc/central_suporte_access";
const transitionKey = "POST rpc/central_suporte_transition";
const cancellationKey = "POST rpc/central_suporte_can_cancel";
function identity(resolved = actor, nativeRole = resolved.role) {
  routes.set(resolveKey, resolved);
  routes.set(profileKey, [{ role: nativeRole, approver_configured: true }]);
}
function enter(form = { code: token, view: "chamados" }, origin = hub) {
  return entry.POST(new NextRequest(central + path + "/hub-session", {
    method: "POST", body: new URLSearchParams(form), headers: origin ? { origin } : {},
  }));
}
function get(params, headers = { cookie }, endpoint = path) {
  return new NextRequest(central + endpoint + "?" + new URLSearchParams(params), { headers });
}
function mutation(action, overrides = {}, endpoint = path) {
  const headers = { cookie, origin: central, "x-central-subject": userId, "content-type": "application/json", ...overrides };
  for (const key of Object.keys(headers)) if (headers[key] === null) delete headers[key];
  return new NextRequest(central + endpoint, { method: "POST", headers, body: JSON.stringify({ action, ticketId, text: "Decisão de teste" }) });
}

const integrationSecret = "central-integration-auth-fixture-0001";
const integrationsSubject = { id: other, subject: userId, units: ["salto", "sorocaba", "mentoria", "outra"] };
function integrationCall(action, { system = "central", actor = integrationsSubject, input = {}, secret = integrationSecret } = {}) {
  return integration.POST(new Request(central + "/api/hub/integrations", {
    method: "POST",
    headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
    body: JSON.stringify({ system, action, input, actor }),
  }));
}

test("o conector de integrações exige credencial própria e o papel atual de suporte global", async t => {
  const previous = process.env.HUB_INTEGRATIONS_SECRET;
  process.env.HUB_INTEGRATIONS_SECRET = integrationSecret;
  t.after(() => {
    if (previous === undefined) delete process.env.HUB_INTEGRATIONS_SECRET;
    else process.env.HUB_INTEGRATIONS_SECRET = previous;
  });
  assert.equal((await integrationCall("status", { secret: "invalid" })).status, 401);
  assert.equal((await integrationCall("status", { actor: { ...integrationsSubject, units: ["salto"] } })).status, 403);
  assert.equal((await integrationCall("status", { input: { unit: "salto" } })).status, 400);
  assert.equal((await integrationCall("whatsapp-process", { system: "mentoria" })).status, 404);
  assert.equal(calls.length, 0);
  routes.set("POST rpc/central_suporte_role", "approver");
  assert.equal((await integrationCall("status")).status, 403);
  routes.set("POST rpc/central_suporte_role", "support");
  const response = await integrationCall("status", { system: "mentoria" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { provider: "supabase", status: "ready" });
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("o conector confere no Vault o hash quando a credencial está no banco compartilhado", async t => {
  const previous = process.env.HUB_INTEGRATIONS_SECRET;
  delete process.env.HUB_INTEGRATIONS_SECRET;
  t.after(() => {
    if (previous !== undefined) process.env.HUB_INTEGRATIONS_SECRET = previous;
  });
  const verify = "POST rpc/hub_verify_integration_secret";
  routes.set(verify, false);
  assert.equal((await integrationCall("status", { system: "mentoria", secret: token })).status, 401);
  assert.deepEqual(calls[0].body, { p_system: "mentoria", p_digest: hash(token) });
  routes.set(verify, true);
  routes.set("POST rpc/central_suporte_role", "support");
  assert.equal((await integrationCall("status", { system: "mentoria", secret: token })).status, 200);
});

test("o Hub consulta a fila e reutiliza o processamento do WhatsApp sem devolver segredos", async t => {
  const settings = {
    HUB_INTEGRATIONS_SECRET: integrationSecret,
    CENTRAL_SUPPORT_WHATSAPP_ENABLED: "1",
    CENTRAL_SUPPORT_WHATSAPP_TOKEN: "fixture-token",
    CENTRAL_SUPPORT_WHATSAPP_PHONE_ID: "123456",
    CENTRAL_SUPPORT_WHATSAPP_SUPPORT_TO: "5515999999999",
    CENTRAL_SUPPORT_WHATSAPP_NEW_TEMPLATE: "fixture_template",
  };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  routes.set("POST rpc/central_suporte_role", "support");
  routes.set("HEAD support_whatsapp_jobs", new Response(null, { headers: { "content-range": "0-1/2" } }));
  routes.set("POST rpc/support_claim_whatsapp_jobs", []);
  assert.deepEqual(await (await integrationCall("status")).json(), { provider: "whatsapp", status: "ready", queued: 2 });
  assert.deepEqual(await (await integrationCall("whatsapp-process")).json(), { processed: 0 });
  assert.deepEqual(calls.at(-1).body, { p_limit: 12 });
  assert.equal(calls[1].params.get("status"), "in.(pending,sending)");
  process.env.CENTRAL_SUPPORT_WHATSAPP_ENABLED = "0";
  assert.equal((await integrationCall("whatsapp-process")).status, 409);
  assert.equal(calls.at(-1).key, "POST rpc/central_suporte_role");
});

test("alterações nativas da Mentoria só alcançam a conta autorizada pelo chamado", async t => {
  const previous = process.env.HUB_INTEGRATIONS_SECRET;
  process.env.HUB_INTEGRATIONS_SECRET = integrationSecret;
  t.after(() => {
    if (previous === undefined) delete process.env.HUB_INTEGRATIONS_SECRET;
    else process.env.HUB_INTEGRATIONS_SECRET = previous;
  });
  const email = "conta@ceoclubmentoria.com.br";
  const native = { id: other, email, nome: "Conta", role: "mentorado", status: "Ativo" };
  const authorized = { login_alvo: email, email_usuario: "solicitante@example.test", categoria: "desativacao_acesso",
    identidade_verificada: false, aprovador_id: userId, decidido_em: "2026-12-04T18:00:00Z" };
  routes.set("POST rpc/central_suporte_role", "support");
  routes.set("GET suporte_tickets", [authorized]);
  routes.set("GET profiles", [native]);
  const act = (action, input = {}) => integrationCall(action, { system: "mentoria", input: { ticketId, ...input } });
  const read = await act("account-overview");
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), {
    login: "conta@ceoclubmentoria", profile: { ...native, email: "conta@ceoclubmentoria" }, actions: ["account-update"],
  });
  assert.equal(calls.at(-1).params.get("email"), "eq." + email);
  assert.equal((await act("account-archive", { profileId: other, identityConfirmed: true, confirmed: true })).status, 409);
  assert.equal((await act("account-update", { profileId: userId, fields: { nome: "Outro" } })).status, 409);
  assert.equal((await act("account-update", { profileId: other, fields: { nome: "Outro" } })).status, 400);
  assert.equal((await act("account-update", { profileId: other, identityConfirmed: true, fields: { id: userId } })).status, 400);
  routes.set("GET profiles", [{ ...native, status: "Cancelado" }]);
  assert.equal((await act("account-archive", { profileId: other, identityConfirmed: true })).status, 400);
  routes.set("POST rpc/central_support_admin_claim", Response.json({ code: "23505" }, { status: 409 }));
  assert.equal((await act("account-archive", { profileId: other, identityConfirmed: true, confirmed: true })).status, 409);
  assert.equal(calls.at(-1).body.p_resource, other);
  assert.equal(calls.at(-1).body.p_action, "account.archive");

  routes.set("GET suporte_tickets", [{ ...authorized, categoria: "ativacao_acesso" }]);
  routes.set("GET profiles", []);
  assert.deepEqual((await (await act("account-overview")).json()).actions, ["account-create"]);
  assert.equal((await act("account-create", { identityConfirmed: true, fields: { nome: "Conta", email: "outro@ceoclubmentoria" } })).status, 409);
  assert.equal(calls.at(-1).key, "GET profiles");
  assert.equal((await act("account-create", { identityConfirmed: true, fields: { nome: "Conta", email: "conta@ceoclubmentoria" } })).status, 409);
  assert.equal(calls.at(-1).body.p_resource, email);

  routes.set("GET profiles", [native]);
  assert.equal((await act("account-code", { profileId: other })).status, 400);
  routes.set("POST rpc/central_suporte_reservar_codigo", Response.json({ code: "PT409", message: "Já existe código" }, { status: 409 }));
  assert.equal((await act("account-code", { profileId: other, identityConfirmed: true })).status, 409);
  assert.deepEqual(calls.at(-1).body, { p_actor_id: userId, p_ticket_id: ticketId, p_profile_id: other });
});

test("pedidos de acesso do LYVRA e STERYA vinculam o login nativo correto", async () => {
  const create = "POST rpc/central_suporte_create";
  routes.set(create, ticketId);
  const body = { action: "create", unidade: "outra", categoria: "acesso",
    assunto: "Ativar um acesso", mensagem: "Acesso de uma pessoa", idempotency: ticketId,
    nome: "Pessoa Teste", email: "contato@example.test" };
  const submit = (sistema, login_alvo) => queue.POST(new NextRequest(central + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, sistema, login_alvo }),
  }));
  assert.equal((await submit("lyrva", "nome@ceoclubhub")).status, 400);
  assert.equal((await submit("sterya", "")).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await submit("lyrva", "Pessoa@lyvrafinanceiro")).status, 200);
  assert.equal(calls.at(-1).body.p_login_alvo, "pessoa@lyvrafinanceiro");
  assert.equal(calls.at(-1).body.p_unidade, "outra");
  assert.equal((await submit("sterya", "Pessoa@ceoclubcpe")).status, 200);
  assert.equal(calls.at(-1).body.p_login_alvo, "pessoa@cpe.ceoclub");
});

test("chamados autenticados com empresa usam os identificadores validados no banco", async () => {
  const create = "POST rpc/hub_create_company_ticket";
  const companyId = "dddd0000-0000-4000-8000-000000000004";
  const branchId = "eeee0000-0000-4000-8000-000000000005";
  identity({ ...actor, role: "requester" });
  routes.set(create, ticketId);
  const request = {
    action: "create", sistema: "cc-one", categoria: "acesso", companyId, branchId,
    assunto: "Ativar um acesso", mensagem: "Acesso de uma pessoa", idempotency: ticketId,
    hub_login_alvo: "Nome@ceoclubhub",
  };
  const submit = (overrides = {}) => queue.POST(new NextRequest(central + path, {
    method: "POST", headers: { cookie, origin: central, "x-central-subject": userId, "content-type": "application/json" },
    body: JSON.stringify({ ...request, ...overrides }),
  }));

  assert.equal((await submit({ companyId: "inválida" })).status, 400);
  assert.equal((await submit({ companyId: null })).status, 400);
  assert.equal((await submit({ sistema: "mentoria" })).status, 400);
  assert.equal(calls.filter(call => call.key === create).length, 0);

  assert.equal((await submit({ unidade: "outra" })).status, 200);
  assert.deepEqual(calls.at(-1).body, {
    p_actor_id: userId, p_sistema: "cc-one", p_company_id: companyId, p_branch_id: branchId,
    p_categoria: "acesso", p_assunto: request.assunto, p_mensagem: request.mensagem,
    p_nome: null, p_email: null, p_rate_bucket: null, p_idempotencia: ticketId, p_login_alvo: "nome@ceoclubhub",
  });
  assert.equal((await submit({ branchId: null })).status, 200);
  assert.equal(calls.at(-1).body.p_branch_id, null);

  assert.equal((await submit({ sistema: "nezva", categoria: "bug" })).status, 200);
  assert.equal(calls.at(-1).body.p_sistema, "nezva");
  assert.equal(calls.at(-1).body.p_login_alvo, null);
});

test("a entrada aceita só o formulário do Hub, com código, fila e chamado válidos", async () => {
  assert.equal(entry.GET, undefined);
  for (const origin of ["", central, hub + ".example.test", hub + ":8080"]) {
    assert.equal((await enter(undefined, origin)).status, 403);
  }
  for (const bad of ["", token.slice(1), token + "A", token.slice(1) + "/"]) {
    assert.equal((await enter({ code: bad, view: "chamados" })).status, 400);
  }
  assert.equal((await enter({ code: token, view: "integracoes" })).status, 400);
  assert.equal((await enter({ code: token, view: "acessos", ticket: "inválido" })).status, 400);
  assert.equal((await enter([["code", token], ["view", "chamados"], ["view", "acessos"]])).status, 400);
  assert.equal((await entry.POST(new NextRequest(central + path + "/hub-session", {
    method: "POST", headers: { origin: hub, "content-type": "application/json" }, body: "{}",
  }))).status, 415);
});

test("a troca envia apenas hashes e o redirecionamento 303 leva somente a fila e o chamado", async () => {
  routes.set(exchangeKey, { ...actor, expiresAt });
  for (const view of ["chamados", "acessos", "aprovacoes"]) {
    const form = { code: token, view };
    if (view === "aprovacoes") form.ticket = ticketId;
    const res = await enter(form);
    assert.equal(res.status, 303);
    const destination = new URL(res.headers.get("location"), central);
    const params = form.ticket ? { aba: view, ticket: ticketId } : { aba: view };
    assert.equal(destination.href, central + "/central-suporte?" + new URLSearchParams(params));
    const value = res.cookies.get("__Host-central-hub")?.value;
    assert.match(value, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(value, token);
    const setCookie = res.headers.get("set-cookie");
    for (const flag of [/; HttpOnly/i, /; Secure/i, /; SameSite=Lax/i, /; Path=\/(?:;|$)/i]) assert.match(setCookie, flag);
    assert.doesNotMatch(setCookie, /; Domain=/i);
    assert.deepEqual(calls.at(-1).body, { p_code_hash: hash(token), p_local_hash: hash(value) });
    assert.match(res.headers.get("cache-control"), /no-store/);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  }
});

test("a entrada recusa códigos já usados e vínculos sem sujeito ou papel de equipe", async () => {
  for (const invalid of [{ userId: "inválido", role: "support" }, { userId, role: "unrecognized" },
    Response.json({ code: "PT401", message: "Entrada expirada" }, { status: 401 })]) {
    routes.set(exchangeKey, invalid);
    const res = await enter();
    assert.equal(res.status, 401);
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(res.headers.get("location"), null);
  }
});

test("a descoberta verifica o vínculo e o papel nativo a cada consulta", async () => {
  identity();
  const request = () => queue.GET(get({ mode: "role" }));
  const res = await request();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.role, "support");
  assert.equal(data.userId, userId);
  assert.equal(data.ticketSession, true);
  assert.deepEqual(calls.map(c => c.body), [{ p_local_hash: hash(local) }, { p_actor_id: userId }]);
  identity(actor, "approver");
  assert.equal((await request()).status, 403);
  routes.set(resolveKey, Response.json({ code: "PT401", message: "Revogado" }, { status: 401 }));
  assert.equal((await request()).status, 401);
});

test("o cookie só autoriza a fila; um bearer explícito tem precedência", async () => {
  assert.equal((await admin.GET(get({}, { cookie }, path + "/administracao"))).status, 401);
  assert.equal((await admin.POST(mutation("approve", {}, path + "/administracao"))).status, 401);
  assert.equal((await queue.GET(get({ mode: "role" }, { cookie, authorization: "Basic inválido" }))).status, 401);
});

test("mudanças pela sessão de chamados exigem a origem da Central e o mesmo sujeito", async () => {
  for (const origin of [null, hub, central + ".example.test"]) {
    assert.equal((await queue.POST(mutation("approve", { origin }))).status, 403);
  }
  assert.equal(calls.length, 0);
  routes.set(resolveKey, actor);
  for (const subject of [null, other]) {
    assert.equal((await queue.POST(mutation("approve", { "x-central-subject": subject }))).status, 401);
  }
  assert.deepEqual(calls.map(c => c.key), [resolveKey, resolveKey]);
});

test("suporte pode aprovar, negar ou encaminhar usando a mesma transição autorizada", async () => {
  identity();
  routes.set(transitionKey, ticketId);
  for (const action of ["approve", "deny", "forward"]) {
    assert.equal((await queue.POST(mutation(action))).status, 200);
    assert.equal(calls.at(-1).key, transitionKey);
    assert.equal(calls.at(-1).body.p_action, action);
    assert.equal(calls.at(-1).body.p_actor_id, userId);
    assert.equal(calls.at(-1).body.p_ticket_id, ticketId);
  }
  routes.set(transitionKey, Response.json({ code: "PT409", message: "Etapa inválida" }, { status: 409 }));
  assert.equal((await queue.POST(mutation("approve"))).status, 409);
});

test("uma decisão encaminhada fica disponível somente à aprovadora designada", async () => {
  routes.set("GET central_suporte_events", []);
  routes.set("GET suporte_ticket_mensagens", []);
  routes.set(cancellationKey, false);
  for (const [role, assigned, expected] of [["approver", userId, true], ["approver", other, false], ["support", userId, false]]) {
    identity({ userId, role });
    routes.set("GET suporte_tickets", [{ id: ticketId, usuario_id: userId, etapa: "aguardando_dra", encaminhado_para_id: assigned }]);
    const res = await queue.GET(get({ ticket: ticketId }, { cookie, "x-central-subject": userId }));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).canDecideForwarded, expected);
    const detail = calls.findLast(c => c.key === "GET suporte_tickets");
    if (role === "approver") assert.equal(detail.params.get("or"), `(encaminhado_para_id.eq.${userId},usuario_id.eq.${userId})`);
  }
});

test("o cancelamento exige sessão válida e mantém o motivo definido pela Central", async () => {
  const denied = await queue.POST(mutation("cancel", { origin: hub }));
  assert.equal(denied.status, 403);
  assert.equal(calls.length, 0);

  identity({ userId, role: "requester" });
  routes.set(transitionKey, ticketId);
  const response = await queue.POST(mutation("cancel"));
  assert.equal(response.status, 200);
  assert.deepEqual(calls.at(-1).body, {
    p_actor_id: userId, p_ticket_id: ticketId, p_action: "cancel", p_text: null, p_proof_path: null,
  });

  routes.set(transitionKey, Response.json({ code: "PT409", message: "Operação em andamento" }, { status: 409 }));
  const conflict = await queue.POST(mutation("cancel"));
  assert.equal(conflict.status, 409);
  assert.match((await conflict.json()).error, /operação em andamento/);
});

test("o detalhe usa a elegibilidade do banco e a fila reconhece chamados cancelados", async () => {
  identity({ userId, role: "requester" });
  const directoryScope = { hub_company_id: other, hub_branch_id: null, hub_company_name: "Empresa de teste", hub_branch_name: null };
  routes.set("GET suporte_tickets", [{ id: ticketId, usuario_id: userId, etapa: "triagem", ...directoryScope }]);
  routes.set("GET suporte_ticket_mensagens", []);
  for (const eligible of [true, false]) {
    routes.set(cancellationKey, eligible);
    const response = await queue.GET(get({ ticket: ticketId }, { cookie, "x-central-subject": userId }));
    assert.equal(response.status, 200);
    const detail = await response.json();
    assert.equal(detail.canCancel, eligible);
    for (const [key, value] of Object.entries(directoryScope)) assert.equal(detail.ticket[key], value);
    const read = calls.findLast(call => call.key === "GET suporte_tickets");
    assert.equal(read.params.get("or"), `(usuario_id.eq.${userId})`);
    assert.match(read.params.get("select"), /hub_company_id,hub_branch_id,hub_company_name,hub_branch_name/);
    assert.deepEqual(calls.findLast(call => call.key === cancellationKey).body, {
      p_actor_id: userId, p_ticket_id: ticketId,
    });
  }

  routes.set("GET suporte_tickets", [{ id: ticketId, usuario_id: userId, etapa: "cancelado" }]);
  const response = await queue.GET(get({ etapa: "cancelado" }, { cookie, "x-central-subject": userId }));
  assert.equal(response.status, 200);
  assert.equal(calls.findLast(call => call.key === "GET suporte_tickets").params.get("etapa"), "eq.cancelado");
});
