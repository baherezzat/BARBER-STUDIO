import defaults from "./defaults.js";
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

async function readSmallJson(request,limit=8192) {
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
const validText=(v,max=500)=>typeof v==="string"&&v.length<=max&&!/[<>\u0000]/.test(v);
const required=v=>validText(v,120)&&v.trim().length>0;
const number=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const list=(a,max,check,min=0)=>Array.isArray(a)&&a.length>=min&&a.length<=max&&a.every(check);
const key=v=>typeof v==="string"&&/^[a-z0-9][a-z0-9_-]{0,89}$/i.test(v)&&!Object.hasOwn(Object.prototype,v);
const photo=v=>typeof v==="string"&&/^(assets\/(?:[\w-]+\/)+[\w-]+\.(?:webp|svg|png|jpg)|\/api\/photo\/[a-f0-9-]{36})$/.test(v);
const distinct=a=>new Set(a).size===a.length;
function validate(s){
 try {
 const names=x=>required(x.nameAr)&&required(x.nameEn)&&validText(x.descAr)&&validText(x.descEn)&&photo(x.img);
 const pair=x=>["ar","en"].every(l=>validText(x[l])&&x[l].trim());
 const items=x=>list(x,40,required);
 if(![s.address,s.workingHours,s.areas,s.title].every(pair)||!/^\+?\d{8,15}$/.test(s.phone)||!/^[1-9]\d{7,14}$/.test(s.whatsapp))return "راجع رقم الهاتف وواتساب الدولي وبيانات الاتصال";
 if(!Object.keys(defaults.social).every(k=>{const url=s.social[k];return url===""||validText(url)&&!/[\s"'\\]/.test(url)&&new URL(url).protocol==="https:"}))return "استخدم روابط آمنة تبدأ بـ https://";
 if(!list(s.catalog,140,x=>key(x.id)&&names(x)&&["home","groom"].includes(x.kind)&&typeof x.enabled==="boolean"&&categories.includes(x.cat)&&number(x.price,0,1000000)&&number(x.duration,1,1440)&&items(x.itemsAr)&&items(x.itemsEn))||!distinct(s.catalog.map(x=>x.id)))return "راجع صور الخدمات وأسماءها وأسعارها ومدتها ومحتويات الباقات";
 if(!list(s.haircuts,80,x=>names(x)&&key(x.slug))||!distinct(s.haircuts.map(x=>x.slug)))return "راجع أسماء القصات وصورها";
 if(!list(s.faq,60,x=>["qAr","aAr","qEn","aEn"].every(k=>validText(x[k],1200)&&x[k].trim())))return "أكمل الأسئلة والإجابات باللغتين";
 if(!list(s.transportFees,80,x=>key(x.key)&&required(x.noteAr)&&required(x.noteEn)&&number(x.fee,0,100000)&&typeof x.confirm==="boolean",1)||!distinct(s.transportFees.map(x=>x.key))||!list(s.gov,50,required,1))return "أضف محافظة ومنطقة على الأقل وراجع الرسوم";
 if(!list(s.workingDays,7,v=>number(v,0,6),1)||!list(s.timeSlots,96,t=>/^(0[1-9]|1[012]):[0-5]\d (AM|PM)$/.test(t),1)||!distinct(s.timeSlots)||!number(s.bookingNoticeMinutes,0,43200)||!number(s.maxAdvanceDays,1,365)||!list(s.closed,365,v=>/^\d{4}-\d\d-\d\d$/.test(v)))return "راجع أيام ومواعيد الحجز والمهلة";
 if(!Object.keys(defaults.images).every(k=>photo(s.images[k]))||!Object.keys(defaults.colors).every(k=>/^#[a-f0-9]{6}$/i.test(s.colors[k]))||!Object.keys(defaults.visible).every(k=>typeof s.visible[k]==="boolean"))return "راجع الصور والألوان والأقسام";
 for(const l of ["ar","en"])if(!Object.keys(defaults.words[l]).every(k=>validText(s.words[l][k])&&s.words[l][k].trim()&&!/"/.test(s.words[l][k])))return "راجع نصوص الواجهة باللغتين واحذف علامات التنصيص المزدوجة";
 return null;
 }catch{return "راجع البيانات والروابط";}
}
async function state(db,id){
 const row=id==null?await db.prepare("SELECT * FROM studio_versions ORDER BY id DESC LIMIT 1").first():await db.prepare("SELECT * FROM studio_versions WHERE id=?").bind(id).first();
 if(row)return {version:row.id,site:JSON.parse(row.data)};
 if(id!=null&&id!==0)return null;
 const rows=await (await catalog(db,true)).json();
 return {version:0,site:{...defaults,catalog:rows.map(x=>({descAr:"",descEn:"",itemsAr:[],itemsEn:[],cat:"home",...x}))}};
}
function published(site){
 return {...site,catalog:site.catalog.filter(x=>x.enabled&&site.visible[x.kind]).map(x=>({...x,home:x.kind==="home"}))};
}
async function manage(request,db,path){
 if(request.method==="GET"){
 if(path==="/admin/site")return json({...await state(db),history:(await db.prepare("SELECT id,created FROM studio_versions ORDER BY id DESC").all()).results});
 if(/^\/admin\/version\/\d+$/.test(path)){const s=await state(db,Number(path.split("/").pop()));return json(s,s?200:404)}
 }
 if(request.method!=="POST"||request.headers.get("Origin")!==new URL(request.url).origin)return json({},403);
 if(path==="/admin/photo"){
 const size=Number(request.headers.get("content-length"));
 if(request.headers.get("Content-Type")!=="image/jpeg"||!number(size,4,850000))return json({},413);
 const bytes=new Uint8Array(await request.arrayBuffer());
 if(bytes.length!==size||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)return json({},400);
 const id=crypto.randomUUID();
 await db.prepare("INSERT INTO studio_images(id,image) VALUES(?,?)").bind(id,bytes.buffer).run();
 return json({url:"/api/photo/"+id});
 }
 if(!["/admin/publish","/admin/preview"].includes(path)||!request.headers.get("content-type")?.startsWith("application/json"))return json({},400);
 const payload=await readSmallJson(request,360000);
 if(!payload||!number(payload.version,0,1e9))return json({error:"البيانات غير صالحة أو حجمها كبير"},400);
 const {version,site}=payload;
 const error=validate(site);
 if(error)return json({error},400);
 if(path==="/admin/preview")return json(published(site));
 const current=await state(db);
 if(current.version!==version)return json({},409);
 if(!version)await db.prepare("INSERT OR IGNORE INTO studio_versions(id,data) VALUES(0,?)").bind(JSON.stringify(current.site)).run();
 const r=await db.prepare("INSERT OR IGNORE INTO studio_versions(id,data) SELECT ?,? WHERE (SELECT MAX(id) FROM studio_versions)=?").bind(version+1,JSON.stringify(site),version).run();
 return json({version:version+1},r.meta.changes?200:409);
}

export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    
    if(request.method==="GET"&&(path==="/api/site"||path==="/api/catalog"||path==="/api/version")){
      const current=await state(env.DB);
      const result=published(current.site);
      if(path==="/api/version")return json({version:current.version});
      return json(path==="/api/site"?{...result,_version:current.version}:result.catalog);
    }
    if(request.method==="GET"&&/^\/api\/photo\/[a-f0-9-]{36}$/.test(path)){
      const row=await env.DB.prepare("SELECT image FROM studio_images WHERE id=?").bind(path.split("/").pop()).first();
      return row?new Response(new Uint8Array(row.image),{headers:{"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"public,max-age=31536000,immutable"}}):new Response(null,{status:404});
    }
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
      if((path==="/admin"||path==="/admin/") && request.method==="GET") {
        const scriptNonce = crypto.randomUUID();
        return new Response(page.replace("SCRIPT_NONCE",scriptNonce), {headers:adminHeaders(scriptNonce)});
      }
      return manage(request,env.DB,path);
    }
    return env.ASSETS.fetch(request);
  }
};
