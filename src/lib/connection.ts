// Bundled builds may set public project values here. Device pairing is optional.
export const bundled={url:'',key:''}
export function validConnection(url:string,key:string){
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url))return false
 if(/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(key))return true
 try{
 const claims=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
 return claims.role==='anon'&&url==='https://'+claims.ref+'.supabase.co'
 }catch{return false}
}
export const pairingKey='sankalp.upsc.connection.v1'
function paired(){
 try{
 const stored=JSON.parse(localStorage.getItem(pairingKey)||'null')
 if(stored&&validConnection(stored.url,stored.key))return stored as typeof bundled
 }catch{/* retain local mode */}
 return bundled
}
export const connection=bundled.url?bundled:paired()
