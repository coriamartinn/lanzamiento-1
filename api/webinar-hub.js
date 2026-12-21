// Una sola función para los endpoints webinar-turn, webinar-discord y webinar-native-retry
// (el plan Hobby de Vercel admite como máximo 12 funciones). vercel.json reescribe las rutas viejas
// /api/webinar-turn, /api/webinar-discord y /api/webinar-native-retry hacia esta con ?action=.
import {createNativeHandler} from '../server/webinar-native-http.js';
import {authorized} from '../server/webinar-routing.js';
import {createNativeService,nativeConfig} from '../server/webinar-native.js';
import {manejar as cuposWeb} from '../server/cupos.js';
export const config={maxDuration:60};

const turn=createNativeHandler('turn');
const discord=createNativeHandler('discord');

async function nativeRetry(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET') return res.status(405).json({error:'method_not_allowed'});
  if(!authorized(req,process.env.CRON_SECRET)) return res.status(401).json({error:'unauthorized'});
  if(process.env.WEBINAR_ROUTING_ENABLED!=='true') return res.status(200).json({status:'disabled'});
  try {
    const config=nativeConfig();
    const service=createNativeService({config});
    const health=await service.health();
    const results=await service.drain({maxJobs:20});
    const degraded=health.staleAwaitingWorkflow>0;
    return res.status(degraded?503:200).json({results,health,...(degraded?{status:'degraded',error:'workflow_followup_missing'}:{})});
  } catch {return res.status(503).json({error:'retry_failed'});}
}

// Contador del Club (/clubacelerator): server/cupos.js usa Request/Response estándar; acá se adapta a (req,res).
async function cupos(req,res) {
  const hasBody=!['GET','HEAD','OPTIONS'].includes(req.method)&&req.body!==undefined&&req.body!==null&&req.body!=='';
  const body=hasBody?(typeof req.body==='string'?req.body:JSON.stringify(req.body)):undefined;
  const url=new URL(req.url,'https://'+(req.headers.host||'localhost'));
  url.searchParams.delete('action');
  const r=await cuposWeb(new Request(url,{method:req.method,headers:{'content-type':'application/json'},body}));
  r.headers.forEach((v,k)=>res.setHeader(k,v));
  return res.status(r.status).send(await r.text());
}

export default function handler(req,res) {
  const action=req.query?.action;
  if(action==='turn') return turn(req,res);
  if(action==='discord') return discord(req,res);
  if(action==='native-retry') return nativeRetry(req,res);
  if(action==='cupos') return cupos(req,res);
  return res.status(404).json({error:'not_found'});
}
