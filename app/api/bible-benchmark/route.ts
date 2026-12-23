import { NextRequest, NextResponse } from "next/server";
import { ENGINES, SYSTEM_PROMPT, type EngineId } from "@/lib/bible-benchmark/config";
export const runtime="nodejs";
export const maxDuration=120;
function endpoint(raw:string,id:EngineId){
 const u=new URL(raw.trim().replace(/\\/+$/,""));
 const h=u.hostname.toLowerCase();
 if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash) throw new Error("Base URL должен быть HTTPS без credentials/query/hash.");
 if(h==="localhost"||h.endsWith(".local")||h==="::1"||/^127\\./.test(h)||/^10\\./.test(h)||/^192\\.168\\./.test(h)||/^172\\.(1[6-9]|2[0-9]|3[01])\\./.test(h)) throw new Error("Локальные и private network адреса запрещены.");
 if(id!=="custom"&&h!==new URL(ENGINES.find(x=>x.id===id)!.baseUrl).hostname) throw new Error("Base URL этого провайдера нельзя менять.");
 return u.toString().replace(/\\/$/,"");
}
function textOf(p:any){const c=p?.choices?.[0]?.message?.content;if(typeof c==="string")return c.trim();if(Array.isArray(c))return c.map((x:any)=>x?.text||"").join("").trim();if(Array.isArray(p?.content))return p.content.map((x:any)=>x?.type==="text"?x.text:"").join("\\n").trim();return "";}
export async function POST(req:NextRequest){
 const started=Date.now();
 try{
  const b=await req.json();const id=String(b.engineId||"") as EngineId;const e=ENGINES.find(x=>x.id===id);
  if(!e)return NextResponse.json({ok:false,error:"Неизвестный маршрут."},{status:400});
  const key=String(b.apiKey||"").trim(),model=String(b.model||"").trim(),action=b.action==="probe"?"probe":"completion";
  const prompt=String(b.prompt||"");
  if(!key||key.length>4096||!model||model.length>200)return NextResponse.json({ok:false,error:"Нужны API key и точный model ID."},{status:400});
  if(action==="completion"&&(!prompt.trim()||prompt.length>12000))return NextResponse.json({ok:false,error:"Пустой или слишком длинный prompt."},{status:400});
  const base=endpoint(String(b.baseUrl||e.baseUrl),id);const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),100000);
  try{
   let res:Response;
   if(e.protocol==="anthropic"){
    const url=base.endsWith("/v1")?base+"/messages":base+"/v1/messages";
    res=await fetch(url,{method:"POST",signal:ctrl.signal,headers:{"content-type":"application/json","x-api-key":key,"anthropic-version":"2023-06-01"},body:JSON.stringify({model,max_tokens:action==="probe"?24:1400,system:SYSTEM_PROMPT,messages:[{role:"user",content:action==="probe"?"Ответь одним словом: ГОТОВ.":prompt}]})});
   }else{
    const headers:Record<string,string>={"content-type":"application/json",authorization:"Bearer "+key};
    if(id==="openrouter"){headers["HTTP-Referer"]="https://grok-6t0cng9eq-bot-10ad.vercel.app/bible-benchmark";headers["X-Title"]="Bible Engine Benchmark";}
    res=await fetch(base+"/chat/completions",{method:"POST",signal:ctrl.signal,headers,body:JSON.stringify({model,messages:[{role:"system",content:SYSTEM_PROMPT},{role:"user",content:action==="probe"?"Ответь одним словом: ГОТОВ.":prompt}],max_tokens:action==="probe"?24:1400,stream:false,...(id==="nvidia"?{chat_template_kwargs:{enable_thinking:false}}:{})})});
   }
   const raw=await res.text();let p:any={};try{p=raw?JSON.parse(raw):{};}catch{p={raw};}
   if(!res.ok){let msg=String(p?.error?.message||p?.message||p?.detail||p?.raw||res.statusText);if(key)msg=msg.split(key).join("[REDACTED_KEY]");return NextResponse.json({ok:false,engineId:id,model,httpStatus:res.status,error:msg.slice(0,1200),latencyMs:Date.now()-started,requestId:res.headers.get("x-request-id")||undefined});}
   const answer=textOf(p);if(!answer)return NextResponse.json({ok:false,engineId:id,model,httpStatus:res.status,error:"Провайдер вернул пустой ответ.",latencyMs:Date.now()-started});
   return NextResponse.json({ok:true,engineId:id,model,answer:action==="probe"?"PROBE_OK":answer,httpStatus:res.status,latencyMs:Date.now()-started,requestId:p?.id||res.headers.get("x-request-id")||undefined,usage:p?.usage||null});
  }finally{clearTimeout(timer);}
 }catch(err){const aborted=err instanceof Error&&err.name==="AbortError";return NextResponse.json({ok:false,error:aborted?"Timeout 100s; retry was not performed":err instanceof Error?err.message:"Request failed"});}
}
