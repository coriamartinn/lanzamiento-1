import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {isQualified,isMetaQualified} from './qualification';
beforeEach(()=>{vi.resetModules();sessionStorage.clear();const storage=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)});window.fbq=vi.fn();vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true}));});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();delete window.fbq;});
it('keeps high-revenue leads commercially qualified but excludes optimization before and after thanks-page reload',async()=>{
 const revenue='Más de 500.000 USD al mes';
 expect(isQualified(revenue)).toBe(true);expect(isMetaQualified(revenue)).toBe(false);
 let pixel=await import('./pixel');pixel.trackFormSubmitted(true,undefined,isMetaQualified(revenue));
 vi.resetModules();pixel=await import('./pixel');pixel.trackWhatsappClick(true);
 const names=vi.mocked(window.fbq!).mock.calls.filter(c=>c[0]==='track').map(c=>c[1]);
 expect(names).toEqual(['Subscribe','CompleteRegistration']);
 expect(vi.mocked(fetch).mock.calls.map(c=>JSON.parse(String(c[1]?.body)).event_name)).not.toContain('SubmitApplication');
});
it('retains optimization events for the approved revenue range',async()=>{
 const pixel=await import('./pixel');pixel.trackFormSubmitted(true,undefined,isMetaQualified('Entre 30.000 y 50.000 USD al mes'));pixel.trackWhatsappClick(true);
 expect(vi.mocked(window.fbq!).mock.calls.filter(c=>c[0]==='track').map(c=>c[1])).toEqual(['Subscribe','Lead','CompleteRegistration','SubmitApplication']);
});
const tracked=()=>vi.mocked(window.fbq!).mock.calls.filter(c=>c[0]==='track').map(c=>c[1]);
it('desafio: InitiateCheckout sale una sola vez por sesion',async()=>{
 const pixel=await import('./pixel');
 pixel.trackCheckoutStart();pixel.trackCheckoutStart();
 vi.resetModules();const again=await import('./pixel');again.trackCheckoutStart();
 expect(tracked()).toEqual(['InitiateCheckout']);
});
it('desafio: Lead al registrarse, CompleteRegistration al cargar /gracias, Subscribe + SubmitApplication al grupo',async()=>{
 const pixel=await import('./pixel');
 pixel.trackDesafioLead(true,{name:'Ana Perez',email:'',phone:'+5491100000000'});
 vi.resetModules();const gracias=await import('./pixel');
 gracias.trackThanksView();
 expect(tracked()).toEqual(['Lead','CompleteRegistration']);
 gracias.trackGroupJoinClick();gracias.trackGroupJoinClick();
 expect(tracked()).toEqual(['Lead','CompleteRegistration','Subscribe','SubmitApplication']);
 const sent=vi.mocked(fetch).mock.calls.map(c=>JSON.parse(String(c[1]?.body)).event_name);
 expect(sent).toEqual(['Lead','CompleteRegistration','Subscribe','SubmitApplication']);
});
it('desafio: un no calificado no dispara SubmitApplication',async()=>{
 const pixel=await import('./pixel');
 pixel.trackDesafioLead(false);pixel.trackGroupJoinClick();
 expect(tracked()).toEqual(['Lead','Subscribe']);
});
it('desafio: califica de $5M a $50M; menos, mas de $50M o "prefiero no decirlo" no',async()=>{
 const {isDesafioMetaQualified}=await import('./qualification');
 for(const v of ['5M-10M','10M-30M','30M-50M']) expect(isDesafioMetaQualified(v)).toBe(true);
 for(const v of ['lt500k','500k-1M','1M-3M','3M-5M','gt50M','prefiero-no-decirlo']) expect(isDesafioMetaQualified(v)).toBe(false);
});
