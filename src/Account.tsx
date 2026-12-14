import {Admin} from "./mock/Portal";
import React,{useEffect,useState} from 'react';
import {Account,portal,supabase} from './lib/supabase';
import App from './App';

import {localKey} from './lib/progress';
import {useLive} from './lib/live';
const redirect=new URL('./',document.baseURI).href;
const recovery=location.hash.includes('type=recovery');
const message=(e:unknown)=> e instanceof Error? e.message : 'Unable to connect. Please retry.';

export default function AccountGate(){
  const [mode,setMode]=useState<'login'|'signup'|'reset'|'recover'>(recovery?'recover':'login');
  const [account,setAccount]=useState<Account|null>(null);
  const [notice,setNotice]=useState('');
  const [signed,setSigned]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [epoch,refresh]=useState(0);
  const [offer,setOffer]=useState<Account|null>(null);
  const [waiting,setWaiting]=useState('');
  const [uid,setUid]=useState<string|null>(null);
  const device=!supabase;
  useEffect(()=>{
    if(!supabase){
      try{
        const raw=localStorage.getItem(localKey);
        if(raw){const a=JSON.parse(raw);setAccount({...a,status:'device',catalog:{contents:{},revision:0}});}
      }catch{setNotice('Device storage is unavailable. Please enable website storage.');}
      setLoading(false);return;
    }
    let seq=0;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='TOKEN_REFRESHED' && session)return;
      const ticket=++seq;
      setSigned(!!session);
      setUid(session?.user.id??null);
      if(!session){setOffer(null);setLoading(false);setAccount(null);setWaiting('');return;}
      if(event==='PASSWORD_RECOVERY'||mode==='recover'){
        setMode('recover');setAccount(null);setLoading(false);return;
      }
      if(event==='USER_UPDATED')return;
      setTimeout(async()=>{
        if(ticket!==seq)return;
        try{
          const data=await portal<Account|{status:'pending'|'rejected'}>('load');
          if(ticket!==seq)return;
          setNotice('');
          if('id' in data){
            const raw=localStorage.getItem(localKey);
            if(!data.revision && raw && !sessionStorage.getItem('skip-'+data.id) && Object.keys(JSON.parse(raw).progress||{}).length){
              setOffer(data);setAccount(null);
            }else{
              setOffer(null);
              setAccount(prev=>prev?.id===data.id && prev?.status===data.status?prev:data);
            }
            setWaiting('');
          }
          else {setAccount(null);setWaiting(data.status);}
        }catch(e){if(ticket===seq){setAccount(null);setNotice(message(e));}}
        finally{if(ticket===seq)setLoading(false);}
      },0);
    });
    return ()=>{seq++;subscription.unsubscribe();};
  },[epoch,mode==='recover']);
  // While waiting for approval, the admin's decision arrives instantly over Realtime.
  // The slow poll is only a fallback for projects where Realtime is not set up yet.
  useLive(waiting==='pending'?uid:null,{},{
    member:p=>{if(p.status)refresh(n=>n+1);},
    resume:()=>refresh(n=>n+1),
  });
  useEffect(()=>{
    if(waiting!=='pending')return;
    const id=setInterval(()=>refresh(n=>n+1),60000);
    return ()=>clearInterval(id);
  },[waiting]);
  async function logout(){
    if(!supabase)return;
    const {error}=await supabase.auth.signOut({scope:'local'});
    if(error){window.alert(error.message);return;}
    setMode('login');setAccount(null);setNotice('');
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const email=String(data.get('email')||'').trim();
    const password=String(data.get('password')||'');
    const name=String(data.get('name')||'').trim();
    const year=Number(data.get('year'));
    setBusy(true);setNotice('');
    try{
      if((device||mode==='signup')&&!name)throw Error('Enter your name.');
      if(!supabase){
        const a:Account={id:crypto.randomUUID(),status:'device',name,year,revision:0,progress:{},catalog:{revision:0,contents:{}}};
        localStorage.setItem(localKey,JSON.stringify(a));setAccount(a);return;
      }
      if(mode==='signup'){
        const {error,data}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:redirect,data:{full_name:name,target_year:year}}});
        if(error)throw error;
        if(!data.session){setMode('login');setNotice('Check your email to confirm your account. Then sign in to request access.');}
      }else if(mode==='reset'){
        const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:redirect});
        if(error)throw error;
        setNotice('If this email is registered, check your inbox for a reset link.');
      }else if(mode==='recover'){
        const {error}=await supabase.auth.updateUser({password});
        if(error)throw error;
        await logout();setNotice('Password updated. Sign in with your new password.');
      }else{
        const {error}=await supabase.auth.signInWithPassword({email,password});
        if(error)throw error;
      }
    }catch(e){setNotice(message(e));}
    finally{setBusy(false);}
  }
  async function chooseTransfer(accept:boolean){
    if(!offer)return;
    setBusy(true);
    try{
      if(accept){
        const local=JSON.parse(localStorage.getItem(localKey)||'{}');
        if(!local.progress)throw Error('Study data no longer available.');
        const progress={...local.progress};
        for(const key of ['testAttempts','studyPlanTasks','dailyActivities']){
          progress[key]=(progress[key]||[]).map((record:object)=>({...record,student_id:offer.id}));
        }
        const revision=await portal<number>('save',{revision:0,progress});
        setAccount({...offer,progress,revision});
      }else{
        sessionStorage.setItem('skip-'+offer.id,'1');
        setAccount(offer);
      }
      setOffer(null);
    }catch(e){setNotice(message(e));}
    finally{setBusy(false);}
  }
  if(offer)return <main className="entry" data-phone="true"><section className="bg-white">
    <h1>Bring your study progress?</h1>
    <p>This browser has a local study profile. Only import it if it belongs to you. Your original copy stays on this device.</p>
    <button disabled={busy} onClick={()=>chooseTransfer(true)}>Import my progress</button>
    <button disabled={busy} onClick={()=>chooseTransfer(false)}>Start fresh</button>
    <button onClick={logout}>Sign out</button>
    {notice&&<p role="status">{notice}</p>}
  </section></main>;
  if(account)return <App key={account.id} account={account} logout={logout} recheck={()=>refresh(n=>n+1)}/>;
  const profile=device||mode==='signup';
  const label=device?'Start studying':({login:'Sign in',signup:'Create account',reset:'Send reset link',recover:'Set new password'})[mode];
  return <main className="entry" data-phone="true">
    <section className="bg-white">
      <div style={{float:"right"}}><Admin/></div>
      <img width="56" height="56" className="rounded-2xl shadow-lg" src="./sankalp-180.png" alt=""/>
      <h1>Sankalp UPSC</h1>
      {loading?<p>Opening your account…</p>: signed && mode!=='recover'?<>
        <p>{waiting==='pending'?'Your application is waiting for admin approval. You will be let in the moment it is approved.':waiting==='rejected'?'Your application was declined. Contact your administrator.':'Account unavailable.'}</p>
        <button onClick={()=>refresh(n=>n+1)}>Check again</button>
        <button onClick={logout}>Sign out</button>
      </>:<>
        <p>{device?'Personal study on this device. Progress stays in this browser. Clearing website data deletes it.':mode==='signup'?'Verify your email, then sign in for admin approval.':'Prelims preparation · GS Paper I and CSAT'}</p>
        <form onSubmit={submit} key={mode}>
          {profile&&<><label>Your name<input name="name" maxLength={80} required autoComplete="name"/></label>
            <label>Target exam year<input name="year" type="number" required min={new Date().getFullYear()} max={2100} defaultValue={new Date().getFullYear()+1}/></label></>}
          {!device && mode!=='recover'&&<label>Email<input type="email" name="email" required autoComplete="email"/></label>}
          {!device && mode!=='reset'&&<label>{mode==='recover'?'New password':'Password'}<input type="password" name="password" minLength={mode==='login'?1:8} required autoComplete={mode==='login'?'current-password':'new-password'}/></label>}
          <button disabled={busy}>{busy?'Please wait…':label}</button>
        </form>
        {!device && <div className="flex flex-wrap gap-4">
          {mode!=='login'&&<button onClick={()=>{setMode('login');setNotice('');}}>Sign in</button>}
          {mode==='login'&&<><button onClick={()=>{setMode('signup');setNotice('');}}>Create account</button><button onClick={()=>{setMode('reset');setNotice('');}}>Forgot password?</button></>}
        </div>}
      </>}
      {notice&&<p role="status">{notice}</p>}
    </section>
  </main>
}
