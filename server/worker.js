import { createRemoteJWKSet, jwtVerify } from "jose";
import loginPage from "./login.html";
import page from "./admin.html";

const json = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function adminHeaders(scriptNonce, login = false) {
  const google = login ? " https://accounts.google.com" : "";
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    "Content-Security-Policy": `default-src 'self'; script-src 'self' 'nonce-${scriptNonce}'${google}; style-src 'self' 'unsafe-inline'${google}; frame-src 'self'${google}; connect-src 'self'${google}; img-src 'self' data:${google}; form-action 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`
  };
}

async function readSmallJson(request) {
  const limit = 8192;
  if (!request.body || Number(request.headers.get("Content-Length")) > limit) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0, source = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) { await reader.cancel(); return null; }
      source += decoder.decode(value, { stream: true });
    }
    return JSON.parse(source + decoder.decode());
  } catch { return null; }
  finally { reader.releaseLock(); }
}
const categories = ["hair","beard","skin","haircare","home","nails"];
const clientID = "288684995316-nnq13blo29o2bur5i4tkgins8tqcmtlc.apps.googleusercontent.com";
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const sessionName = "__Host-gr-session";
const nonceName = "__Host-gr-nonce";
function cookie(request,name) {
  const entry=(request.headers.get("Cookie") || "").split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="));
  return entry?.slice(name.length+1);
}
function setCookie(name,value,age) {
  return name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
}
async function identity(request,env,token) {
  const nonce=cookie(request,nonceName);
  if (!nonce || !token || token.length>3900) return null;
  try {
    const {payload}=await jwtVerify(token,keys,{issuer:["https://accounts.google.com","accounts.google.com"],audience:clientID,algorithms:["RS256"],requiredClaims:["exp","sub","email","nonce"]});
    if(payload.nonce!==nonce || payload.email_verified!==true || typeof payload.email!=="string") return null;
    const allowed=await env.DB.prepare("SELECT 1 FROM catalog_owners WHERE email=?").bind(payload.email.toLowerCase()).first();
    return allowed ? payload : null;
  } catch { return null; }
}
function loginScreen() {
  const nonce = crypto.randomUUID();
  const scriptNonce = crypto.randomUUID();
  return new Response(loginPage.replace("SCRIPT_NONCE",scriptNonce).replace("CLIENT_ID_VALUE",clientID).replace("NONCE_VALUE",nonce), {
    headers: {...adminHeaders(scriptNonce,true), "Set-Cookie":setCookie(nonceName,nonce,3600)}
  });
}
async function catalog(db,admin) {
  const active = admin ? "" : " AND enabled=1";
  const {results} = await db.prepare(`
    SELECT item, version, enabled
    FROM catalog
    WHERE COALESCE(json_extract(item, '$.archived'), 0) = 0${active}
    ORDER BY json_extract(item, '$.sortOrder') IS NULL,
             json_extract(item, '$.sortOrder'), rowid
  `).all();
  return json(results.map(row=>({...JSON.parse(row.item),version:row.version,enabled:!!row.enabled})));
}
async function save(request,db) {
  if(request.headers.get("Origin")!==new URL(request.url).origin || !request.headers.get("Content-Type")?.startsWith("application/json")) return json({},403);
  const form=await readSmallJson(request);
  if(!form || !["home","groom"].includes(form.kind) || ![form.nameAr,form.nameEn].every(n=>typeof n==="string" && n.trim() && n.length<=120)
    || !Number.isSafeInteger(form.price) || form.price<0 || form.price>1000000 || !Number.isInteger(form.duration) || form.duration<1 || form.duration>1440
    || typeof form.enabled!=="boolean" || !categories.includes(form.cat)) return json({},400);
  if (form.id !== undefined && (typeof form.id !== "string" || form.id.length > 120)) return json({},400);
  if (form.id && (!Number.isSafeInteger(form.version) || form.version < 0)) return json({},400);
  const existing=form.id && await db.prepare("SELECT item FROM catalog WHERE id=?").bind(form.id).first();
  if(form.id && !existing) return json({},404);
  const item=existing ? JSON.parse(existing.item) : {id:crypto.randomUUID(),kind:form.kind,home:form.kind==="home",itemsAr:[],itemsEn:[],descAr:"",descEn:"",img:form.kind==="home"?"assets/images/editorial/house-call.webp":"assets/images/editorial/groom.webp"};
  if(item.archived) return json({},404);
  if(item.kind!==form.kind) return json({},400);
  Object.assign(item,{nameAr:form.nameAr.trim(),nameEn:form.nameEn.trim(),duration:form.duration,price:form.price,cat:form.cat});
  const result=existing ? await db.prepare("UPDATE catalog SET item=?,enabled=?,version=version+1 WHERE id=? AND version=?").bind(JSON.stringify(item),Number(form.enabled),item.id,form.version).run()
    : await db.prepare("INSERT INTO catalog(id,item,enabled) VALUES(?,?,?)").bind(item.id,JSON.stringify(item),Number(form.enabled)).run();
  return json({id:item.id},result.meta.changes?200:409);
}
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if(path==="/api/catalog" && request.method==="GET") return catalog(env.DB,false);
    if(path==="/admin" || path.startsWith("/admin/")){
      if (request.method==="POST" && (path==="/admin/login" || path==="/admin/logout")) {
        if(request.headers.get("Origin")!==new URL(request.url).origin) return json({},403);
        if(path==="/admin/logout") {
          const headers=new Headers({"Location":"/admin","Cache-Control":"no-store"});
          headers.append("Set-Cookie",setCookie(sessionName,"",0));
          headers.append("Set-Cookie",setCookie(nonceName,"",0));
          return new Response(null,{status:303,headers});
        }
        if(!request.headers.get("Content-Type")?.startsWith("application/json")) return json({},400);
        const data=await readSmallJson(request);
        const token=data?.credential;
        if(typeof token!=="string") return json({},400);
        const who=await identity(request,env,token);
        if(!who) return json({},403);
        return new Response(null,{status:204,headers:{"Cache-Control":"no-store","Set-Cookie":setCookie(sessionName,token,Math.min(3600,who.exp-Math.floor(Date.now()/1000)))}});
      }
      if(!await identity(request,env,cookie(request,sessionName))) {
        if(request.method==="GET" && (path==="/admin" || path==="/admin/")) return loginScreen();
        return json({},403);
      }
      if(path==="/admin/catalog" && request.method==="GET") return catalog(env.DB,true);
      if(path==="/admin/catalog" && request.method==="POST") return save(request,env.DB);
      if((path==="/admin"||path==="/admin/") && request.method==="GET") {
        const scriptNonce = crypto.randomUUID();
        return new Response(page.replace("SCRIPT_NONCE",scriptNonce), {headers:adminHeaders(scriptNonce)});
      }
      return new Response(null,{status:404});
    }
    return env.ASSETS.fetch(request);
  }
};
