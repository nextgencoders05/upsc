import {supabase} from '../lib/supabase'
export const studio=!supabase&&location.hostname==='127.0.0.1'&&location.port==='4190'
export const unavailable=!studio&&!supabase
export const warning='Supabase is not configured. Publishing and synced tests need a dedicated UPSC project.'
export async function request(op:string,payload:object={}){
 let data
 if(supabase){
 const res=await supabase.rpc('sankalp_mock',{op,payload})
 if(res.error)throw Error(res.error.message)
 data=res.data
 }else if(studio){
 const r=await fetch('/api/mock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,payload})})
 data=await r.json()
 }else throw Error(warning)
 if(data?.error)throw Error(data.error)
 return data
}
export const fmt=(v:number)=>Number(v.toFixed(2)).toString()
export const date=(v:string)=>v?new Date(v).toLocaleString():'—'
export const cost=(s:string)=>{const [a,b=1]=s.split('/').map(Number);return a/b}
export const option=(r:any,c:string)=>r['option_'+c.toLowerCase()]
export type Props={run:(f:()=>Promise<unknown>)=>void,call:(op:string,p?:object)=>Promise<any>,go:(view:string,item?:any)=>void,data:any,item:any}
