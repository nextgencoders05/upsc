import {useCallback,useEffect,useState,useRef} from 'react';
import {Account,portal,Progress} from './supabase';
export const localKey='sankalp.personal.v1';
const message=(e:unknown)=> e instanceof Error? e.message : 'Unable to connect. Please retry.';
const conflict=(e:unknown)=> /changed elsewhere|another window/i.test(message(e));

type Keyed={id:string};
function byId<T extends Keyed>(remote:T[]=[],local:T[]=[],pick:(r:T,l:T)=>T=(_r,l)=>l){
  const out=new Map<string,T>();
  for(const r of remote)out.set(r.id,r);
  for(const l of local){const r=out.get(l.id);out.set(l.id,r?pick(r,l):l);}
  return Array.from(out.values());
}
const union=(a:string[]=[],b:string[]=[])=>Array.from(new Set([...a,...b]));

/** Combine progress made on two devices (or tabs) at the same time, so neither side loses work. */
export function merge(local:Progress,remote:Progress):Progress{
  const counts={...remote.revisionCounts};
  for(const [k,v] of Object.entries(local.revisionCounts||{}))counts[k]=Math.max(v,counts[k]??0);
  return {
    completedChapterIds:union(remote.completedChapterIds,local.completedChapterIds),
    bookmarkedChapterIds:union(remote.bookmarkedChapterIds,local.bookmarkedChapterIds),
    revisionCounts:counts,
    dailyActivities:byId(remote.dailyActivities,local.dailyActivities),
    achievements:byId(remote.achievements,local.achievements,(r,l)=>r.unlocked&&!l.unlocked?r:l),
    testAttempts:byId(remote.testAttempts,local.testAttempts),
    studyPlanTasks:byId(remote.studyPlanTasks,local.studyPlanTasks,(r,l)=>r.is_completed&&!l.is_completed?r:l),
    dailyTargetMinutes:local.dailyTargetMinutes,
    darkMode:local.darkMode,
  };
}

/**
 * Saves progress as it changes and takes in changes made elsewhere in real time.
 * `shape` fills defaults in the same key order the app uses, `apply` pushes a progress object into app state.
 */
export function useProgress(account:Account,progress:Progress,shape:(p:Partial<Progress>)=>Progress,apply:(p:Progress)=>void){
  const [status,setStatus]=useState('');
  const [retry,setRetry]=useState(0);
  const revision=useRef(account.revision);
  const latest=useRef('');
  const saving=useRef(false);
  const saved=useRef(JSON.stringify(progress));
  const pending=useRef(false);
  const snapshot=JSON.stringify(progress);
  latest.current=snapshot;
  const hooks=useRef({shape,apply});
  hooks.current={shape,apply};

  /** Take in a newer copy from the server or another tab. Unsaved local work is merged, not discarded. */
  const receive=useCallback((remote:Partial<Progress>,rev:number)=>{
    if(rev<=revision.current)return false;
    const {shape,apply}=hooks.current;
    const server=shape(remote);
    const dirty=latest.current!==saved.current;
    revision.current=rev;
    saved.current=JSON.stringify(server);
    const next=dirty?shape(merge(JSON.parse(latest.current),server)):server;
    if(JSON.stringify(next)!==latest.current)apply(next);
    if(dirty)setRetry(x=>x+1);
    return true;
  },[]);

  useEffect(()=>{
    const guard=(e:BeforeUnloadEvent)=>{if(pending.current){e.preventDefault();e.returnValue=true;}};
    window.addEventListener('beforeunload',guard);
    const online=()=>setRetry(x=>x+1);
    window.addEventListener('online',online);
    return ()=>{window.removeEventListener('beforeunload',guard);window.removeEventListener('online',online);};
  },[]);

  // Another tab on this device saved: take in its copy straight away.
  useEffect(()=>{
    if(account.status!=='device')return;
    const onStorage=(e:StorageEvent)=>{
      if(e.key!==localKey||!e.newValue)return;
      try{const a=JSON.parse(e.newValue);receive(a.progress||{},a.revision??0);}catch{/* ignore malformed */}
    };
    window.addEventListener('storage',onStorage);
    return ()=>window.removeEventListener('storage',onStorage);
  },[account.status,receive]);

  useEffect(()=>{
    if(saving.current)return;
    if(saved.current===latest.current){pending.current=false;setStatus('');return;}
    pending.current=true;
    saving.current=true;
    setStatus('Saving…');
    async function flush(){
      try{
        while(saved.current!==latest.current){
          const next=latest.current;
          if(account.status==='device'){
            const current=JSON.parse(localStorage.getItem(localKey)||'{}');
            if((current.revision??0)!==revision.current){
              if(receive(current.progress||{},current.revision??0))return;
              revision.current=current.revision??0;
            }
            localStorage.setItem(localKey,JSON.stringify({...account,revision:revision.current+1,progress:JSON.parse(next)}));
            revision.current++;
          }else{
            if(!navigator.onLine)throw Error('Offline. Saves automatically when you reconnect.');
            try{
              revision.current=await portal<number>('save',{revision:revision.current,progress:JSON.parse(next)});
            }catch(e){
              if(!conflict(e))throw e;
              const fresh=await portal<Account>('load');
              if(!receive(fresh.progress,fresh.revision))throw e;
              return;
            }
          }
          saved.current=next;
        }
        pending.current=false;
        setStatus('');
      }catch(e){setStatus('Unsaved. '+message(e));}
      finally{saving.current=false;}
    }
    void flush();
  },[account,snapshot,retry,receive]);
  return {status,retry:()=>setRetry(x=>x+1),receive,revision:()=>revision.current};
}
