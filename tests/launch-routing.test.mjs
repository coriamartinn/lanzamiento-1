import test from 'node:test';
import assert from 'node:assert/strict';
import {createLaunchRoutingService,LAUNCH_CAMPAIGN_ID} from '../server/launch-routing.js';
import {DESAFIO_REGISTERED_TAG} from '../shared/launch.js';
import {LOCATION_ID,discordMessage} from '../server/webinar-routing.js';
import {publishDiscordJob,createDiscordQueueProcessor,LAUNCH_DISCORD_TOPIC} from '../server/webinar-queue.js';

test('November notifications match the existing setter notice and safely link the lead phone',()=>{
  const job={campaignId:LAUNCH_CAMPAIGN_ID,contactId:'qaContact',setterName:'Carol Garay'};
  const message=discordMessage(job,{name:'QA Carol <@123>',phone:'+1 (202) 555-0135'});
  assert.match(message.embeds[0].title,/Nuevo lead registrado \| Escribile/);
  assert.match(message.embeds[0].description,/https:\/\/wa.me\/12025550135/);
  assert.match(message.embeds[0].description,/contacts\/detail\/qaContact/);
  assert.equal(JSON.stringify(message).includes('28/10'),false);
  assert.deepEqual(message.allowed_mentions,{parse:[]});
  assert.equal(discordMessage(job,{name:'QA',phone:'not-a-phone'}).embeds[0].description.includes('wa.me'),false);
  assert.equal(discordMessage({...job,campaignId:'webinar:2026-10-28:ghl'},{name:'QA'}).embeds[0].title,'Nuevo registro al webinar · 28/10');
});

test('17 December reservations override legacy priority and use their own campaign',async()=>{
  const reservations=[];
  const service=createLaunchRoutingService({
    config:{key:'test',turnFieldId:'turnfield000001',routingMode:'priority_setter_4',revenueFieldId:'revenue000001'},
    store:{reserve:async args=>{reservations.push(args);return {slot:3};}},
    fetchImpl:async(url,options)=>({ok:true,json:async()=>options.method==='PUT'?{}:{contact:{id:'contactlaunch001',locationId:LOCATION_ID,tags:[DESAFIO_REGISTERED_TAG],customFields:[{id:'revenue000001',value:'Más de 100k USD'}]}}}),
  });
  await service.reserveTurn('contactlaunch001',6);
  assert.deepEqual(reservations,[{campaignId:LAUNCH_CAMPAIGN_ID,contactId:'contactlaunch001',totalSetters:6}]);
});

test('launch Discord jobs publish and consume the November reservation, not October',async()=>{
  const job={campaignId:LAUNCH_CAMPAIGN_ID,contactId:'contactlaunch001',status:'complete'};
  let message,options;
  await publishDiscordJob(job,{send:async(topic,payload)=>{assert.equal(topic,LAUNCH_DISCORD_TOPIC);message=payload;}});
  const processor=createDiscordQueueProcessor({env:{WEBINAR_QUEUE_ENABLED:'true'},serviceFactory:args=>{
    options=args;return {state:async()=>job};
  }});
  await processor(message);
  assert.equal(options.campaignId,LAUNCH_CAMPAIGN_ID);
  assert.equal(options.registrationTag,DESAFIO_REGISTERED_TAG);
  await assert.rejects(processor({...message,campaignId:'unknown'}),/INVALID_QUEUE_MESSAGE/);
});

test('launch baseline reserves least-load slots and is validated',async()=>{
  const {launchBaseline}=await import('../server/launch-routing.js');
  assert.equal(launchBaseline({}),null);
  assert.deepEqual(launchBaseline({LAUNCH_SLOT_BASELINE:'0,0,0,0,0,164'}),[0,0,0,0,0,164]);
  assert.throws(()=>launchBaseline({LAUNCH_SLOT_BASELINE:'0,0,0'}),/INVALID_LAUNCH_BASELINE/);
  assert.throws(()=>launchBaseline({LAUNCH_SLOT_BASELINE:'0,0,0,0,0,-1'}),/INVALID_LAUNCH_BASELINE/);
  const reservations=[];
  const service=createLaunchRoutingService({
    config:{key:'test',turnFieldId:'turnfield000001',baseline:[0,0,0,0,0,164]},
    store:{reserve:async args=>{reservations.push(args);return {slot:1};}},
    fetchImpl:async(url,options)=>({ok:true,json:async()=>options.method==='PUT'?{}:{contact:{id:'contactlaunch001',locationId:LOCATION_ID,tags:[DESAFIO_REGISTERED_TAG]}}}),
  });
  await service.reserveTurn('contactlaunch001',6);
  assert.deepEqual(reservations,[{campaignId:LAUNCH_CAMPAIGN_ID,contactId:'contactlaunch001',totalSetters:6,baseline:[0,0,0,0,0,164]}]);
});
