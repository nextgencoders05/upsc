import {useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';

export type LiveState='off'|'connecting'|'live'|'offline';
type Handlers={
  /** Your own progress or approval status changed on the server (another device, or an admin). */
  member?:(payload:{revision?:number,status?:string})=>void,
  /** An admin published new study material. */
  catalog?:(payload:{revision?:number})=>void,
  /** Admins only: someone requested access or a request was reviewed. */
  members?:()=>void,
  /** The app came back to the foreground or back online: catch up on anything missed. */
  resume?:()=>void,
};

/**
 * Subscribes to private Supabase Realtime broadcast topics fed by database triggers
 * (see supabase/migrations/003_sankalp_live.sql). Payloads carry only revision numbers;
 * the app then re-reads data through the access-checked sankalp_portal function.
 */
export function useLive(userId:string|null,opts:{admin?:boolean,catalog?:boolean},handlers:Handlers):LiveState{
  const [state,setState]=useState<LiveState>(supabase?'connecting':'off');
  const ref=useRef(handlers);
  ref.current=handlers;
  useEffect(()=>{
    const resume=()=>{if(document.visibilityState==='visible')ref.current.resume?.();};
    const online=()=>{setState(s=>s==='offline'?'connecting':s);ref.current.resume?.();};
    const offline=()=>setState('offline');
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',online);
    window.addEventListener('offline',offline);
    return ()=>{
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('online',online);
      window.removeEventListener('offline',offline);
    };
  },[]);
  useEffect(()=>{
    const client=supabase;
    if(!client||!userId){setState('off');return;}
    let closed=false;
    type Payload={revision?:number,status?:string};
    const routes:Array<[string,(payload:Payload)=>void]>=[['sankalp:member:'+userId,p=>ref.current.member?.(p)]];
    if(opts.catalog)routes.push(['sankalp:catalog',p=>ref.current.catalog?.(p)]);
    if(opts.admin)routes.push(['sankalp:admins',()=>ref.current.members?.()]);
    const channels=routes.map(([topic,handle])=>client.channel(topic,{config:{private:true}})
      .on('broadcast',{event:'*'},({payload,event})=>{if(['mock','result'].includes(event))window.dispatchEvent(new Event('mock-refresh'));else handle((payload||{}) as Payload)}));
    const ready=new Set<string>();
    let wasLive=false;
    void client.realtime.setAuth().then(()=>{
      if(closed)return;
      for(const ch of channels){
        ch.subscribe(status=>{
          if(closed)return;
          if(status==='SUBSCRIBED'){
            ready.add(ch.topic);
            if(ready.size<channels.length)return;
            setState('live');
            // Reconnected after a drop: fetch whatever was broadcast while we were away.
            if(wasLive)ref.current.resume?.();
            wasLive=true;
          }else{
            ready.delete(ch.topic);
            setState(navigator.onLine?'connecting':'offline');
          }
        });
      }
    });
    return ()=>{closed=true;for(const ch of channels)void client.removeChannel(ch);};
  },[userId,opts.admin,opts.catalog]);
  return state;
}
