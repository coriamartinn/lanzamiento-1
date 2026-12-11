import {DESAFIO_REGISTERED_TAG} from '../shared/launch.js';
import {createNativeService,nativeConfig} from './webinar-native.js';

export const LAUNCH_CAMPAIGN_ID='desafio:2026-12-17:ghl';
export const PREVIOUS_CAMPAIGN_ID='webinar:2026-11-26:ghl';

// LAUNCH_SLOT_BASELINE="0,0,0,0,0,164": contacts each slot already owns, in slot order.
// A slot with a high baseline gets nothing until the others reach it, then it rejoins
// the rotation by itself. Unset = classic round robin.
export function launchBaseline(env=process.env,total=6) {
  const raw=env.LAUNCH_SLOT_BASELINE;
  if(raw===undefined || raw==='') return null;
  const loads=String(raw).split(',').map(value=>value.trim());
  if(loads.length!==total || loads.some(value=>!/^\d{1,7}$/.test(value))) throw new Error('INVALID_LAUNCH_BASELINE');
  return loads.map(Number);
}
export function launchRoutingConfig(env=process.env) {
  return {...nativeConfig({...env,WEBINAR_ROUTING_MODE:'round_robin'}),baseline:launchBaseline(env)};
}
export function createLaunchRoutingService(options={}) {
  return createNativeService({...options,config:{...(options.config||launchRoutingConfig()),routingMode:'round_robin'},campaignId:LAUNCH_CAMPAIGN_ID,registrationTag:DESAFIO_REGISTERED_TAG});
}
