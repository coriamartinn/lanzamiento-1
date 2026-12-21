import {priorityReservation} from './webinar-priority.js';
import {createNativeStore} from './webinar-native-store.js';
import {discordMessage, LOCATION_ID, REGISTRATION_TAG} from './webinar-routing.js';
import {discordDestinations,discordDestination,discordRetrySeconds,discordDestinationKey} from './webinar-discord-destinations.js';

export const NATIVE_CAMPAIGN_ID='webinar:2026-10-28:ghl';
const ID=/^[a-zA-Z0-9]{10,40}$/;
const PROVIDER_TIMEOUT_MS=8000;
const DATABASE_TIMEOUT_MS=5000;
// Claim + parallel CRM validation + Discord + persist result. Include retry
// persistence if a successful Discord response cannot be recorded immediately.
const DELIVERY_BUDGET_MS=2*PROVIDER_TIMEOUT_MS+5*DATABASE_TIMEOUT_MS;

export function nativeConfig(env=process.env) {
  if(env.WEBINAR_ROUTING_ENABLED!=='true') throw new Error('ROUTING_DISABLED');
  if(!env.GHL_API_KEY || env.GHL_LOCATION_ID!==LOCATION_ID || !(env.DATABASE_URL||env.POSTGRES_URL)
    || !ID.test(env.GHL_WEBINAR_TURN_FIELD_ID||'')) throw new Error('ROUTING_NOT_CONFIGURED');
  const routingMode=env.WEBINAR_ROUTING_MODE || 'round_robin';
  if(!['round_robin','priority_setter_4'].includes(routingMode)) throw new Error('INVALID_ROUTING_MODE');
  if(routingMode==='priority_setter_4' && !ID.test(env.GHL_REVENUE_FIELD_ID||'')) throw new Error('REVENUE_FIELD_NOT_CONFIGURED');
  if(env.GHL_PRODUCT_ACQUIRED_FIELD_ID && !ID.test(env.GHL_PRODUCT_ACQUIRED_FIELD_ID)) console.warn('WEBINAR_PRODUCT_FIELD_INVALID_PRIORITY_ALLOWED');
  return {productCheckUnavailable:Boolean(env.GHL_PRODUCT_ACQUIRED_FIELD_ID && !ID.test(env.GHL_PRODUCT_ACQUIRED_FIELD_ID)),productAcquiredFieldId:env.GHL_PRODUCT_ACQUIRED_FIELD_ID,routingMode,revenueFieldId:env.GHL_REVENUE_FIELD_ID,key:env.GHL_API_KEY,turnFieldId:env.GHL_WEBINAR_TURN_FIELD_ID,...discordDestinations(env)};
}

export function parseNativePayload(body={}) {
  const contactId=body.contactId??body.contact_id??body.customData?.contactId;
  const locationId=body.locationId??body.location?.id??body.customData?.locationId;
  if(typeof contactId!=='string'||!ID.test(contactId)) throw new Error('INVALID_CONTACT');
  if(locationId!==LOCATION_ID) throw new Error('WRONG_LOCATION');
  return {contactId,setterId:body.customData?.setterId??body.setterId,totalSetters:body.customData?.totalSetters??8};
}

export function totalSetterCount(value=8) {
  const number=typeof value==='string' && /^\d+$/.test(value)?Number(value):value;
  if(!Number.isSafeInteger(number)||number<1||number>50) throw new Error('INVALID_TOTAL_SETTERS');
  return number;
}

export function createNativeService({store,config,fetchImpl=fetch,campaignId=NATIVE_CAMPAIGN_ID,registrationTag=REGISTRATION_TAG,now=Date.now,deadlineAt=now()+55000}={}) {
  config ||= nativeConfig();
  store ||= createNativeStore({deadlineAt,now});
  const remaining=()=>deadlineAt-now();
  function providerSignal() {
    const available=Math.floor(remaining()-DATABASE_TIMEOUT_MS);
    if(available<=0) throw new Error('ROUTING_DEADLINE');
    return AbortSignal.timeout(Math.min(PROVIDER_TIMEOUT_MS,available));
  }
  async function ghl(path,{method='GET',body}={}) {
    const response=await fetchImpl(`https://services.leadconnectorhq.com${path}`,{
      method,headers:{Authorization:`Bearer ${config.key}`,Version:'2021-07-28','Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body),signal:providerSignal(),
    });
    if(!response.ok) throw new Error(`GHL_${response.status}`);
    return response.json();
  }
  async function getContact(contactId) {
    if(typeof contactId!=='string'||!ID.test(contactId)) throw new Error('INVALID_CONTACT');
    const {contact}=await ghl(`/contacts/${encodeURIComponent(contactId)}`);
    if(!contact || contact.locationId!==LOCATION_ID) throw new Error('WRONG_LOCATION');
    if(!contact.tags?.includes(registrationTag)) throw new Error('NOT_REGISTERED');
    return contact;
  }
  async function getSetter(setterId) {
    if(typeof setterId!=='string'||!ID.test(setterId)) throw new Error('INVALID_SETTER');
    const result=await ghl(`/users/${encodeURIComponent(setterId)}`);
    const user=result.user||result;
    const locations=user.roles?.locationIds||user.locationIds;
    if(user.id!==setterId || !Array.isArray(locations) || !locations.includes(LOCATION_ID)) throw new Error('SETTER_WRONG_LOCATION');
    const name=(user.name||[user.firstName,user.lastName].filter(Boolean).join(' ')).trim();
    if(!name || name.length>150) throw new Error('INVALID_SETTER');
    return {id:setterId,name};
  }
  async function reserveTurn(contactId,totalSetters=8) {
    const count=totalSetterCount(totalSetters);
    const contact=await getContact(contactId);
    // Least-load mode (launch): one starting load per slot replaces fixed round robin.
    const policy=config.baseline?{baseline:config.baseline}:priorityReservation(contact,config,count);
    const job=await store.reserve({campaignId,contactId,totalSetters:count,...policy});
    if(!job) throw new Error('TURN_NOT_RESERVED');
    // The only CRM write in this service. GHL's workflow owns all follower
    // actions; no owner, follower, tags or other custom fields are sent here.
    await ghl(`/contacts/${encodeURIComponent(contactId)}`,{method:'PUT',body:{customFields:[{id:config.turnFieldId,field_value:job.slot}]}});
    return job;
  }
  async function enqueueDiscord(contactId,setterId) {
    // Validate both before creating a durable delivery job. Names from webhook
    // custom data are UI labels only; the API provides the authoritative name.
    const [contact,setter,reserved]=await Promise.all([
      getContact(contactId),getSetter(setterId),store.get({campaignId,contactId}),
    ]);
    if(!reserved) throw new Error('NOT_RESERVED');
    if(reserved.setterId && reserved.setterId!==setterId) throw new Error('SETTER_CONFLICT');
    if(reserved.status==='complete') return reserved;
    if(!contact.followers?.includes(setterId)) throw new Error('FOLLOWER_NOT_CONFIRMED');
    const job=await store.selectSetter({campaignId,contactId,setterId,setterName:setter.name});
    if(!job) throw new Error('NOT_RESERVED');
    if(job.setterId!==setterId) throw new Error('SETTER_CONFLICT');
    return job;
  }
  async function process(job) {
    if(job.status!=='pending_discord') return job.status==='complete'?'complete':'invalid_stage';
    try {
      const destination=discordDestination(config,job.setterId);
      const destinationKey=discordDestinationKey(destination.webhookUrl);
      const cooldown=await store.discordCooldown({destinationKey});
      if(cooldown.disabled || Date.parse(cooldown.blockedUntil)>now()) {
        const error=new Error(cooldown.disabled?'DISCORD_DESTINATION_DISABLED':'DISCORD_COOLDOWN');
        error.retryAfter=cooldown.disabled?3600:Math.min(86400,Math.max(1,Math.ceil((Date.parse(cooldown.blockedUntil)-now())/1000)));
        throw error;
      }
      const [contact,setter]=await Promise.all([getContact(job.contactId),getSetter(job.setterId)]);
      if(!contact.followers?.includes(job.setterId)) throw new Error('FOLLOWER_NOT_CONFIRMED');
      if(remaining()<PROVIDER_TIMEOUT_MS+3*DATABASE_TIMEOUT_MS) throw new Error('ROUTING_DEADLINE');
      const response=await fetchImpl(destination.webhookUrl,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(discordMessage({...job,setterName:setter.name},contact)),signal:providerSignal()});
      if(!response.ok) {
        const error=new Error(`DISCORD_${response.status}`);
        if(response.status===429) {
          const data=await response.json().catch(()=>({}));
          error.retryAfter=discordRetrySeconds(response,data);
          const global=data.global===true || response.headers?.get?.('X-RateLimit-Global')==='true' || response.headers?.get?.('X-RateLimit-Scope')==='global';
          await store.setDiscordCooldown({destinationKey:global?'global':destinationKey,delaySeconds:error.retryAfter,errorCode:'DISCORD_429'}).catch(()=>{});
        } else if([401,403,404].includes(response.status)) {
          // Invalid credentials/endpoints must not be hammered by every lead.
          // A replacement webhook changes the hash and is immediately usable.
          await store.setDiscordCooldown({destinationKey,delaySeconds:response.status===403?3600:86400,disabled:response.status!==403,errorCode:`DISCORD_${response.status}`}).catch(()=>{});
          error.retryAfter=3600;
        }
        throw error;
      }
      const message=await response.json();
      if(!message.id) throw new Error('DISCORD_UNCONFIRMED');
      const completed=await store.complete(job,{messageId:message.id});
      if(!completed)return 'lease_lost';
      // Delivery is already persisted before recording optional rate metadata,
      // so a metadata failure cannot make this completed notification repeat.
      if(response.headers?.get?.('X-RateLimit-Remaining')==='0') {
        const reset=Number(response.headers?.get?.('X-RateLimit-Reset-After'));
        if(Number.isFinite(reset)&&reset>0) {
          await store.setDiscordCooldown({destinationKey,delaySeconds:Math.min(86400,Math.ceil(reset)+1),errorCode:'DISCORD_BUCKET_EMPTY'}).catch(()=>{});
        }
      }
      return 'complete';
    } catch(error) {
      const errorCode=/^(GHL_\d+|DISCORD_\d+|DISCORD_DESTINATION_MISSING|DISCORD_DESTINATION_DISABLED|DISCORD_COOLDOWN|WRONG_LOCATION|NOT_REGISTERED|INVALID_SETTER|SETTER_WRONG_LOCATION|FOLLOWER_NOT_CONFIRMED|DISCORD_UNCONFIRMED|ROUTING_DEADLINE)$/.test(error.message)?error.message:'DELIVERY_FAILED';
      const delaySeconds=error.retryAfter||Math.min(3600,30*2**Math.min(job.attemptCount||1,7));
      try {await store.retry(job,{errorCode,delaySeconds});}
      catch {
        // Preserve the provider's cooldown in durable Queue retry even when
        // Postgres is temporarily unavailable to save the per-job backoff.
        const failure=new Error('RETRY_PERSIST_FAILED');failure.afterSeconds=delaySeconds;throw failure;
      }
      return 'retry_scheduled';
    }
  }
  async function drain({contactId=null,maxJobs=20}={}) {
    const results=[];
    for(let index=0;index<maxJobs && remaining()>=DELIVERY_BUDGET_MS;index++) {
      const [job]=await store.claim({campaignId,contactId,limit:1,leaseSeconds:180});
      if(!job) break;
      results.push(await process(job));
    }
    return results;
  }
  return {reserveTurn,enqueueDiscord,process,drain,health:()=>store.health({campaignId}),state:contactId=>store.get({campaignId,contactId})};
}
