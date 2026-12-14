// Private, single machine edition. Never proxy this listener to a network.
import {PGlite} from '@electric-sql/pglite'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'
import {readFileSync, existsSync} from 'node:fs'
import {createServer} from 'node:http'
import {resolve} from 'node:path'
import {homedir} from 'node:os'
import {randomUUID} from 'node:crypto'
process.umask(0o077)
const db=new PGlite(process.env.STUDIO_DB||resolve(homedir(),'.sankalp-private'),{extensions:{pgcrypto}})
const read=p=>readFileSync(p,'utf8')
if(!(await db.query("select to_regclass('sankalp.mock_admin') as t")).rows[0].t){
 const password=process.env.INITIAL
 if(!password)throw Error('Set INITIAL privately for first setup only')
 const uid=randomUUID()
 await db.transaction(async tx=>{
 await tx.exec(read('tests/live.sql').split('insert into auth.users')[0].split('\n').slice(3).join('\n'))
 for(const file of ['002_sankalp_accounts','003_sankalp_live','004_mock'])await tx.exec(read('supabase/migrations/'+file+'.sql'))
 await tx.query("insert into auth.users(id,email,email_confirmed_at) values($1,'local@localhost',now())",[uid])
 await tx.query("insert into sankalp.owners values('local@localhost')")
 await tx.query("insert into sankalp.members(id,student_name,target_year) values($1,$2,extract(year from now())+1)",[uid,process.env.STUDENT||'Local profile'])
 await tx.query("insert into sankalp.mock_admin(login,secret) values('MAN9BHARA',extensions.crypt($1,extensions.gen_salt('bf',11)))",[password])
 })
}
delete process.env.INITIAL
const uid=(await db.query('select id from auth.users')).rows[0].id
await db.exec("set test.id='"+uid+"'; set role authenticated;")
const host='127.0.0.1:'+(process.env.PORT||4190)
const root=existsSync('dist/index.html')?'dist':'.'
const types={html:'text/html',js:'application/javascript',mjs:'application/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json',wasm:'application/wasm'}
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Frame-Options','DENY')
 if(req.headers.host!==host){res.writeHead(403);return res.end()}
 try{
 const path=new URL(req.url,'http://'+host).pathname
 if(path==='/api/mock' && req.method==='POST' && req.headers.origin==='http://'+host && req.headers['content-type']==='application/json'){
 let text=''
 req.setEncoding('utf8')
 for await(const chunk of req){text+=chunk;if(text.length>4000000)throw Error('Request too large')}
 const {op,payload}=JSON.parse(text)
 res.setHeader('content-type','application/json')
 const {rows}=await db.query('select public.sankalp_mock($1,$2) as data',[op,payload])
 return res.end(JSON.stringify(rows[0].data))
 }
 if(!/^\/((assets|ocr)\/[\w.-]+|index\.html|sankalp-\d+\.png|app.webmanifest)?$/.test(path)){res.writeHead(404);return res.end()}
 const file=root+(path==='/'?'/index.html':path)
 res.setHeader('content-type',types[file.split('.').pop()]||'application/octet-stream')
 res.end(readFileSync(file))
 }catch(e){res.writeHead(400);res.end(JSON.stringify({error:e.message}))}
}).listen(Number(host.split(':')[1]),'127.0.0.1',()=>console.log('Private studio http://'+host))
