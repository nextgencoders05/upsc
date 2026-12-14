import {bundled,pairingKey,validConnection,connection} from '../lib/connection'
import {supabase} from '../lib/supabase'
import {useState} from 'react'
export default function Pair(){
 const [error,say]=useState('')
 if(bundled.url||import.meta.env.VITE_SUPABASE_URL)return null
 if(supabase)return <details className="pane"><summary>Project connection</summary><p>{connection.url}</p>
 <button onClick={async()=>{if(confirm('Sign out and return to the device profile?')){await supabase!.auth.signOut({scope:'local'});localStorage.removeItem(pairingKey);location.reload()}}}>Disconnect this device</button></details>
 return <details className="pane"><summary>Connect a dedicated Supabase project</summary>
 <p>Use only your own UPSC project after applying the migrations. Pair both devices with the same project. Only enter a publishable key. Your device profile stays on this device.</p>
 <form onSubmit={async e=>{
 e.preventDefault()
 const form=new FormData(e.currentTarget),url=String(form.get('project')).trim().replace(/\/$/,''),key=String(form.get('key')).trim()
 if(!validConnection(url,key)){say('Check the project URL and public key.');return}
 try{
 const r=await fetch(url+'/auth/v1/settings',{headers:{apikey:key}})
 if(!r.ok)throw Error()
 if(!confirm('Use '+url+' for sign-in and cloud data?'))return
 localStorage.setItem(pairingKey,JSON.stringify({url,key}));location.reload()
 }catch{say('Cannot verify Supabase Auth. Check project details and connectivity.')}
 }}>
 <label>Project URL<input type="url" name="project" required/></label>
 <label>Publishable key<input name="key" autoComplete="off" required/></label>
 <button>Connect project</button><p>{error}</p></form></details>
}
