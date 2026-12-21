import {randomUUID} from 'node:crypto';

const identifier=/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
const campaignIdentifier=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const leaseIdentifier=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function checked(value,pattern,field) {
  if(typeof value!=='string' || !pattern.test(value)) throw new TypeError(`Invalid ${field}`);
  return value;
}
function integer(value,min,max,field) {
  if(!Number.isSafeInteger(value) || value<min || value>max) throw new TypeError(`Invalid ${field}`);
  return value;
}
const campaign=value=>checked(value,campaignIdentifier,'campaignId');
const contact=value=>checked(value,identifier,'contactId');
const owner=job=>[campaign(job?.campaignId),contact(job?.contactId),checked(job?.leaseToken,leaseIdentifier,'leaseToken')];
function mapJob(row) {
  if(!row) return null;
  return {
    campaignId:row.campaign_id,contactId:row.contact_id,
    sequence:integer(Number(row.sequence),1,Number.MAX_SAFE_INTEGER,'sequence'),
    slot:row.slot,totalSetters:row.total_setters,setterId:row.setter_id,setterName:row.setter_name,
    status:row.status,attemptCount:row.attempt_count,nextAttemptAt:row.next_attempt_at,
    leaseToken:row.lease_token,leaseExpiresAt:row.lease_expires_at,lastErrorCode:row.last_error_code,
    discordMessageId:row.discord_message_id,createdAt:row.created_at,updatedAt:row.updated_at,completedAt:row.completed_at,
  };
}

export function createNativeStore({databaseUrl=process.env.DATABASE_URL||process.env.POSTGRES_URL,query,deadlineAt=Infinity,now=Date.now}={}) {
  let clientPromise;
  const execute=query || (async(text,parameters,options)=>{
    if(!databaseUrl) throw new Error('Workflow database is not configured');
    clientPromise ||= import('@neondatabase/serverless').then(({neon})=>neon(databaseUrl));
    const client=await clientPromise;
    options.fetchOptions.signal.throwIfAborted();
    return client.query(text,parameters,options);
  });
  async function rawRows(text,parameters) {
    const remaining=Math.floor(deadlineAt-now());
    if(remaining<=0) throw new Error('ROUTING_DEADLINE');
    const result=await execute(text,parameters,{fetchOptions:{signal:AbortSignal.timeout(Math.min(5000,remaining))}});
    return Array.isArray(result)?result:result.rows;
  }
  async function rows(text,parameters) {return (await rawRows(text,parameters)).map(mapJob);}
  async function first(text,parameters) {return (await rows(text,parameters))[0]||null;}
  return {
    async discordCooldown({destinationKey}) {
      checked(destinationKey,/^[0-9a-f]{64}$/,'destinationKey');
      const [row]=await rawRows(`SELECT max(blocked_until) AS blocked_until, coalesce(bool_or(disabled), false) AS disabled
        FROM public.webinar_discord_cooldowns WHERE destination_key IN ($1, 'global')`,[destinationKey]);
      return {blockedUntil:row.blocked_until,disabled:row.disabled};
    },
    async setDiscordCooldown({destinationKey,delaySeconds,disabled=false,errorCode}) {
      await rawRows(`INSERT INTO public.webinar_discord_cooldowns (destination_key, blocked_until, disabled, last_error_code)
        VALUES ($1, clock_timestamp() + make_interval(secs => $2), $3, $4)
        ON CONFLICT (destination_key) DO UPDATE SET
          blocked_until = greatest(webinar_discord_cooldowns.blocked_until, excluded.blocked_until),
          disabled = webinar_discord_cooldowns.disabled OR excluded.disabled,
          last_error_code = excluded.last_error_code, updated_at = clock_timestamp()`,[
        checked(destinationKey,/^(global|[0-9a-f]{64})$/,'destinationKey'),
        integer(Math.ceil(delaySeconds),1,86400,'delaySeconds'),Boolean(disabled),checked(errorCode,/^[A-Z0-9_]{1,80}$/,'errorCode'),
      ]);
    },
    async health({campaignId}) {
      const [row]=await rawRows(`SELECT
        count(*) FILTER (WHERE status = 'awaiting_workflow') AS awaiting_workflow,
        count(*) FILTER (WHERE status = 'awaiting_workflow' AND created_at < clock_timestamp() - interval '15 minutes') AS stale_awaiting_workflow,
        count(*) FILTER (WHERE status = 'pending_discord') AS pending_discord
        FROM public.webinar_native_jobs WHERE campaign_id = $1`,[campaign(campaignId)]);
      return {awaitingWorkflow:Number(row.awaiting_workflow),staleAwaitingWorkflow:Number(row.stale_awaiting_workflow),pendingDiscord:Number(row.pending_discord)};
    },
    reserve:({campaignId,contactId,totalSetters,prioritySlot=null,excludedSlot=null,baseline=null})=>{
      const params=[campaign(campaignId),contact(contactId),integer(totalSetters,1,50,'totalSetters')];
      if(baseline!==null) {
        // Least-load rotation: one starting load per slot; mutually exclusive with fixed policies.
        if(prioritySlot!==null || excludedSlot!==null) throw new TypeError('Conflicting routing policy');
        if(!Array.isArray(baseline) || baseline.length!==totalSetters) throw new TypeError('Invalid baseline');
        const loads=baseline.map(load=>integer(load,0,1000000,'baseline'));
        return first('SELECT * FROM public.webinar_native_reserve_balanced($1, $2, $3, $4::integer[])',[...params,`{${loads.join(',')}}`]);
      }
      if(prioritySlot===null && excludedSlot===null) return first('SELECT * FROM public.webinar_native_reserve($1, $2, $3)',params);
      if(prioritySlot!==null && excludedSlot!==null) throw new TypeError('Conflicting routing policy');
      return first('SELECT * FROM public.webinar_native_reserve($1, $2, $3, $4::integer, $5::integer)',[
        ...params,prioritySlot===null?null:integer(prioritySlot,1,totalSetters,'prioritySlot'),
        excludedSlot===null?null:integer(excludedSlot,1,totalSetters,'excludedSlot'),
      ]);
    },
    get:({campaignId,contactId})=>first('SELECT * FROM public.webinar_native_jobs WHERE campaign_id = $1 AND contact_id = $2',[
      campaign(campaignId),contact(contactId),
    ]),
    selectSetter({campaignId,contactId,setterId,setterName}) {
      if(typeof setterName!=='string'||!setterName.trim()||setterName.trim().length>150) throw new TypeError('Invalid setter name');
      return first('SELECT * FROM public.webinar_native_select_setter($1, $2, $3, $4)',[
        campaign(campaignId),contact(contactId),checked(setterId,identifier,'setterId'),setterName.trim(),
      ]);
    },
    claim:({campaignId,contactId=null,limit=1,leaseSeconds=180})=>rows('SELECT * FROM public.webinar_native_claim($1, $2, $3, $4::uuid, $5) ORDER BY sequence',[
      campaign(campaignId),contactId===null?null:contact(contactId),integer(limit,1,25,'limit'),randomUUID(),integer(leaseSeconds,30,600,'leaseSeconds'),
    ]),
    complete:(job,{messageId})=>first('SELECT * FROM public.webinar_native_complete($1, $2, $3::uuid, $4)',[
      ...owner(job),checked(messageId,/^[0-9]{1,30}$/,'messageId'),
    ]),
    retry:(job,{errorCode,delaySeconds=60})=>first('SELECT * FROM public.webinar_native_retry($1, $2, $3::uuid, $4, $5)',[
      ...owner(job),checked(errorCode,/^[A-Za-z0-9_.:-]{1,160}$/,'errorCode'),integer(Math.ceil(delaySeconds),1,86400,'delaySeconds'),
    ]),
  };
}
