import {useEffect,useState,useRef} from 'react';
import {Account,portal,Progress} from './supabase';
export const localKey='sankalp.personal.v1';
const message=(e:unknown)=> e instanceof Error? e.message : 'Unable to connect. Please retry.';

export function useProgress(account:Account,progress:Progress){
  const [status,setStatus]=useState('');
  const [retry,setRetry]=useState(0);
  const revision=useRef(account.revision);
  const latest=useRef('');
  const saving=useRef(false);
  const saved=useRef(JSON.stringify(progress));
  const pending=useRef(false);
  const snapshot=JSON.stringify(progress);
  useEffect(()=>{
    const guard=(e:BeforeUnloadEvent)=>{if(pending.current){e.preventDefault();e.returnValue=true;}};
    window.addEventListener('beforeunload',guard);
    return ()=>window.removeEventListener('beforeunload',guard);
  },[]);
  useEffect(()=>{
    latest.current=snapshot;
    if(saving.current || saved.current===snapshot)return;
    pending.current=true;
    saving.current=true;
    setStatus('Saving…');
    async function flush(){
      try{
        while(saved.current!==latest.current){
          const next=latest.current;
          if(account.status==='device'){
            const current=JSON.parse(localStorage.getItem(localKey)||'{}');
            if((current.revision??0)!==revision.current)throw Error('Changes in another window. Reload to continue.');
            localStorage.setItem(localKey,JSON.stringify({...account,revision:revision.current+1,progress:JSON.parse(next)}));
            revision.current++;
          }else{
            revision.current=await portal<number>('save',{revision:revision.current,progress:JSON.parse(next)});
          }
          saved.current=next;
        }
        pending.current=false;
        setStatus('');
      }catch(e){setStatus('Unsaved. '+message(e));}
      finally{saving.current=false;}
    }
    void flush();
  },[account,snapshot,retry]);
  return {status,retry:()=>setRetry(x=>x+1)};
}

