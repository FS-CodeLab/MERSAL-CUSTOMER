import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const encryptionKey = Deno.env.get("MERSAL_PAYOUT_ENCRYPTION_KEY") || "";
const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

function b64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)); }
function unb64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
async function aesKey() {
  if (!encryptionKey || encryptionKey.length < 32) throw new Error("MERSAL_PAYOUT_ENCRYPTION_KEY must be configured in Supabase Edge Function secrets (32+ characters).");
  const raw = new TextEncoder().encode(encryptionKey).slice(0, 32);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encrypt(value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await aesKey();
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return `v1.${b64(iv)}.${b64(new Uint8Array(cipher))}`;
}
async function decrypt(value: string) {
  const [version, iv, cipher] = value.split(".");
  if (version !== "v1" || !iv || !cipher) throw new Error("Invalid encrypted provider credentials.");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(), unb64(cipher));
  return JSON.parse(new TextDecoder().decode(plain));
}
function getPath(value: any, path: string): any { return path.split(".").reduce((v, k) => v?.[k], value); }
function expand(value: any, vars: Record<string, string>): any {
  if (typeof value === "string") return value.replace(/\$\{(amount|mobile|reference|currency|description)\}/g, (_, k) => vars[k] ?? "");
  if (Array.isArray(value)) return value.map(v => expand(v, vars));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, expand(v, vars)]));
  return value;
}
function safeEndpoint(base: string, path: string) {
  const u = new URL(path, base);
  if (u.protocol !== "https:") throw new Error("Payout endpoint must use HTTPS.");
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) throw new Error("Private or local payout endpoints are not allowed.");
  return u.toString();
}
async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)))].map(x => x.toString(16).padStart(2,"0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json({ error: "Invalid session" }, 401);
    const { data: isAdmin, error: roleError } = await adminClient.rpc("is_admin", { p_uid: user.id });
    if (roleError || !isAdmin) return json({ error: "Admin permission required" }, 403);

    const body = await req.json();
    if (body.action === "save_config") {
      const c = body.config || {};
      const base = String(c.base_url || "").trim();
      const payoutPath = String(c.payout_path || "").trim();
      if (!base || !payoutPath || payoutPath.includes("..") || !payoutPath.startsWith("/")) return json({ error: "Base URL and absolute payout path are required." }, 400);
      safeEndpoint(base, payoutPath);
      if (c.status_path) safeEndpoint(base, String(c.status_path));
      const credentials = c.credentials || {};
      const hasCredentials = Object.values(credentials).some((value: any) => String(value || "").length > 0);
      let encrypted: string;
      if (hasCredentials) encrypted = await encrypt(credentials);
      else {
        const { data: existing } = await adminClient.from("payout_provider_config").select("encrypted_credentials").eq("id", "global").maybeSingle();
        if (!existing?.encrypted_credentials) return json({ error: "Enter provider credentials on the first save." }, 400);
        encrypted = existing.encrypted_credentials;
      }
      const row = { id: "global", provider_name: String(c.provider_name || "custom"), base_url: base, payout_path: payoutPath, status_path: c.status_path || null, auth_mode: c.auth_mode || "none", auth_header_name: c.auth_header_name || null, signature_header_name: c.signature_header_name || null, timestamp_header_name: c.timestamp_header_name || null, response_status_path: c.response_status_path || "status", response_reference_path: c.response_reference_path || "reference", success_values: c.success_values || ["paid","success","completed","succeeded"], processing_values: c.processing_values || ["pending","processing","accepted","queued"], payload_template: c.payload_template || { amount: "${amount}", mobile: "${mobile}", external_reference: "${reference}", currency: "ILS", description: "MERSAL withdrawal" }, encrypted_credentials: encrypted, is_enabled: !!c.is_enabled, updated_by: user.id, updated_at: new Date().toISOString() };
      const { error } = await adminClient.from("payout_provider_config").upsert(row);
      if (error) throw error;
      return json({ success: true, message: "Payout provider configuration saved securely." });
    }
    if (body.action === "config_status") {
      const { data, error } = await adminClient.from("payout_provider_config").select("provider_name,base_url,payout_path,status_path,auth_mode,is_enabled,updated_at").eq("id", "global").maybeSingle();
      if (error) throw error;
      return json({ configured: !!data, config: data });
    }
    if (body.action === "dispatch") {
      const requestId = String(body.withdrawal_id || "");
      if (!requestId) return json({ error: "withdrawal_id is required" }, 400);
      const { data: cfg, error: cfgError } = await adminClient.from("payout_provider_config").select("*").eq("id", "global").maybeSingle();
      if (cfgError) throw cfgError;
      if (!cfg?.is_enabled) return json({ error: "Payout provider is not configured or enabled." }, 409);
      const { data: withdrawal, error: wError } = await adminClient.from("withdrawal_requests").select("*").eq("id", requestId).single();
      if (wError) throw wError;
      if (withdrawal.status !== "pending" || !["not_configured","queued"].includes(withdrawal.payout_state)) return json({ error: "Withdrawal is not eligible for a new payout attempt.", payout_state: withdrawal.payout_state }, 409);
      const { data: profile, error: pError } = await adminClient.from("profiles").select("phone,full_name").eq("id", withdrawal.user_id).single();
      if (pError) throw pError;
      const credentials = await decrypt(cfg.encrypted_credentials);
      const reference = `MERSAL-${withdrawal.id}`;
      const vars = { amount: String(withdrawal.amount), mobile: String(withdrawal.account_details || profile.phone || ""), reference, currency: "ILS", description: `MERSAL withdrawal ${reference}` };
      const payload = expand(cfg.payload_template, vars);
      const endpoint = safeEndpoint(cfg.base_url, cfg.payout_path);
      const headers: Record<string,string> = { "Content-Type": "application/json", "Idempotency-Key": reference, "X-External-Reference": reference };
      if (cfg.auth_mode === "basic") headers.Authorization = `Basic ${btoa(`${credentials.username || ""}:${credentials.password || ""}`)}`;
      if (cfg.auth_mode === "bearer") headers.Authorization = `Bearer ${credentials.token || ""}`;
      if (cfg.auth_mode === "api_key") headers[cfg.auth_header_name || "X-API-Key"] = String(credentials.apiKey || "");
      if (cfg.auth_mode === "hmac_sha256") {
        const timestamp = Math.floor(Date.now()/1000).toString();
        const bodyText = JSON.stringify(payload);
        headers[cfg.timestamp_header_name || "X-Timestamp"] = timestamp;
        headers[cfg.signature_header_name || "X-Signature"] = await hmac(String(credentials.privateKey || ""), `${timestamp}.${bodyText}`);
        if (credentials.username) headers["X-API-Username"] = String(credentials.username);
        if (credentials.password) headers["X-API-Password"] = String(credentials.password);
      }
      await adminClient.from("withdrawal_requests").update({ payout_state: "processing", payout_submitted_at: new Date().toISOString(), payout_message: "Payout request submitted; awaiting provider response." }).eq("id", requestId);
      let response: Response;
      let responseText = "";
      try { response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000) }); responseText = await response.text(); }
      catch (e) { await adminClient.from("withdrawal_requests").update({ payout_state: "needs_review", payout_message: "Provider response was not received; verify provider status before retrying." }).eq("id", requestId); return json({ error: "Provider response is unknown. Do not retry until status is checked.", payout_state: "needs_review" }, 202); }
      let providerData: any = {}; try { providerData = JSON.parse(responseText); } catch { providerData = { raw: responseText.slice(0, 1000) }; }
      const providerStatus = String(getPath(providerData, cfg.response_status_path) ?? "").toLowerCase();
      const providerRef = getPath(providerData, cfg.response_reference_path);
      if (!response.ok) {
        await adminClient.from("withdrawal_requests").update({ payout_state: "failed", payout_response_code: response.status, payout_message: `Provider rejected request (${response.status}).` }).eq("id", requestId);
        return json({ error: "Provider rejected payout request.", http_status: response.status, payout_state: "failed" }, 502);
      }
      if ((cfg.success_values || []).map((x: string)=>x.toLowerCase()).includes(providerStatus)) {
        const { error: updateError } = await adminClient.from("withdrawal_requests").update({ status: "approved", reviewed_by: user.id, payout_state: "paid", provider_reference: providerRef ? String(providerRef) : reference, payout_response_code: response.status, payout_message: "Provider confirmed successful payout.", payout_completed_at: new Date().toISOString() }).eq("id", requestId);
        if (updateError) throw updateError;
        return json({ success: true, payout_state: "paid", provider_reference: providerRef || reference });
      }
      if ((cfg.processing_values || []).map((x: string)=>x.toLowerCase()).includes(providerStatus) || !providerStatus) {
        await adminClient.from("withdrawal_requests").update({ status: "approved", reviewed_by: user.id, payout_state: "processing", provider_reference: providerRef ? String(providerRef) : reference, payout_response_code: response.status, payout_message: "Provider accepted the request; awaiting final settlement." }).eq("id", requestId);
        return json({ success: true, payout_state: "processing", provider_reference: providerRef || reference });
      }
      await adminClient.from("withdrawal_requests").update({ payout_state: "needs_review", payout_response_code: response.status, payout_message: "Unrecognized provider status; manual reconciliation required." }).eq("id", requestId);
      return json({ error: "Unrecognized provider response. Manual reconciliation required.", payout_state: "needs_review" }, 202);
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) { return json({ error: e instanceof Error ? e.message : "Unexpected payout gateway error" }, 500); }
});
