import { createRemoteJWKSet, jwtVerify } from "jose";
import page from "./admin.html";

const json = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const categories = ["hair","beard","skin","haircare","home"];
let keys;
async function owner(request,env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_ISSUER || !env.ACCESS_AUD) return false;
  try {
    keys ??= createRemoteJWKSet(new URL("/cdn-cgi/access/certs",env.ACCESS_ISSUER));
    const {payload} = await jwtVerify(token,keys,{issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUD,algorithms:["RS256"],requiredClaims:["exp","email"]});
    return !!await env.DB.prepare("SELECT 1 FROM catalog_owners WHERE email=?").bind(payload.email.toLowerCase()).first();
  } catch { return false; }
}
async function catalog(db,admin) {
  const filter = admin ? "" : " WHERE enabled=1";
  const {results} = await db.prepare("SELECT item,version,enabled FROM catalog"+filter+" ORDER BY rowid").all();
  return json(results.map(row=>({...JSON.parse(row.item),version:row.version,enabled:!!row.enabled})));
}
async function save(request,db) {
  if(request.headers.get("Origin")!==new URL(request.url).origin || !request.headers.get("Content-Type")?.startsWith("application/json")) return json({},403);
  const form=await request.json().catch(()=>null);
  if(!form || !["home","groom"].includes(form.kind) || ![form.nameAr,form.nameEn].every(n=>typeof n==="string" && n.trim() && n.length<=120)
    || !Number.isSafeInteger(form.price) || form.price<0 || form.price>1000000 || !Number.isInteger(form.duration) || form.duration<1 || form.duration>1440
    || typeof form.enabled!=="boolean" || !categories.includes(form.cat)) return json({},400);
  const existing=form.id && await db.prepare("SELECT item FROM catalog WHERE id=?").bind(form.id).first();
  if(form.id && !existing) return json({},404);
  const item=existing ? JSON.parse(existing.item) : {id:crypto.randomUUID(),kind:form.kind,home:form.kind==="home",itemsAr:[],itemsEn:[],descAr:"",descEn:"",img:form.kind==="home"?"assets/images/editorial/house-call.webp":"assets/images/editorial/groom.webp"};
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
      if(!await owner(request,env)) return new Response("دخول الإدارة يتطلب تسجيل الدخول بحساب صاحب الصالون.",{status:403,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
      if(path==="/admin/catalog" && request.method==="GET") return catalog(env.DB,true);
      if(path==="/admin/catalog" && request.method==="POST") return save(request,env.DB);
      if((path==="/admin"||path==="/admin/") && request.method==="GET") return new Response(page,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
      return new Response(null,{status:404});
    }
    return env.ASSETS.fetch(request);
  }
};
