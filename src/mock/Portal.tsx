import Pair from "./Pair"
import {useEffect,useState,useRef} from 'react'
import {createPortal} from 'react-dom'
import {ShieldCheck, BookOpenCheck, ArrowLeft, LoaderCircle, ChevronRight} from 'lucide-react'
import {request,date,cost,fmt,Props,studio,unavailable,warning} from './api'
import Editor from './Editor'
import {Exam,Result} from './Exam'
import {csv} from './files'
import './mock.css'

const adminMenu=['Dashboard','Question Papers','Upload Question Paper','Question Bank','Manage Mock Tests','Student Results','Performance Analytics','Settings']
const studentMenu=['Available Tests','Upcoming Tests','In Progress','Completed Tests','Previous Results']
const open=(v:string)=>window.dispatchEvent(new CustomEvent('mock-open',{detail:v}))
export function Admin(){return <button type="button" className="shieldbtn" onClick={()=>open('Admin Login')}><ShieldCheck size={17}/>Admin</button>}
export function MockEntry(){
 return <button className="mockentry" onClick={()=>open('Mock Tests')}><BookOpenCheck/><span><b>Mock Tests</b><small>Question papers, timed exams and results</small></span><ChevronRight/></button>
}
function status(p:any,now:number){
 if(!p.published)return 'Draft'
 if(!p.enabled)return 'Disabled'
 if(Date.parse(p.body.end)<=now)return 'Expired'
 if(Date.parse(p.body.start)>now)return 'Scheduled'
 return 'Active'
}
function Stats({data:d}:Props){
 const papers=d.papers,all=d.attempts.filter((m:any)=>m.result&&!m.practice),scores=all.map((m:any)=>m.result.percentage)
 const sum=(key:string)=>all.reduce((s:number,m:any)=>s+m.result[key],0),n=all.length,now=Date.parse(d.now)
 const values:Record<string,any>={'Total questions':papers.reduce((s:number,p:any)=>s+p.count,0),'Question papers':papers.length,
 'Active mock tests':papers.filter((p:any)=>status(p,now)==='Active').length,'Disabled mock tests':papers.filter((p:any)=>status(p,now)==='Disabled').length,
 'Completed tests':n,'Pending tests':papers.filter((p:any)=>['Scheduled','Active'].includes(status(p,now))&&!all.some((m:any)=>m.paper===p.id&&!m.archived)).length,
 'Average score':n?fmt(sum('percentage')/n)+'%':'—','Highest score':n?fmt(Math.max(...scores))+'%':'—',
 'Student accuracy':n?fmt(100*sum('correct')/Math.max(1,sum('correct')+sum('wrong')))+'%':'—','Last active':date(d.last)}
 return <div className="pane"><h2>Performance</h2><div className="gridm">{Object.entries(values).map(([k,v])=><p key={k}>{k}<strong>{v}</strong></p>)}</div>
 {all.slice().reverse().map((m:any)=><div key={m.id}>{m.title} · #{m.serial} · {fmt(m.result.percentage)}%<progress max={100} value={Math.max(0,m.result.percentage)}/></div>)}</div>
}
function History({data,call,go,run,admin,view}:Props&{admin:boolean,view:string}){
 const attempts=data.attempts.filter((m:any)=>view==='In Progress'?!m.finished:!!m.finished&&(view!=='Previous Results'||m.released))
 return <>
 {admin&&<button onClick={()=>csv([['Student','Paper','Attempt','Started','Submitted','Score','Max','Correct','Wrong','Skipped','Accuracy','Practice','Reset'],...attempts.map((m:any)=>[m.student,m.title,m.serial,m.started,m.finished,m.result.score,m.result.maximum,m.result.correct,m.result.wrong,m.result.skip,m.result.accuracy,m.practice,m.archived])],'Results')}>Export results to CSV</button>}
 {!attempts.length&&<div className="pane">No attempts in this section.</div>}
 {attempts.map((m:any)=><div key={m.id} className="pane"><h3>{m.title} · #{m.serial} {m.archived?'· Reset':''}</h3>
 <p>{m.student} · {date(m.started)} · {m.practice?'Practice':m.finished?'Completed':'In progress'}</p>
 {m.result?<p>{fmt(m.result.score)} / {m.result.maximum} · {fmt(m.result.accuracy)}% accuracy</p>:m.finished&&<p>Awaiting release</p>}
 <div className="line">
 <button className="primary" onClick={()=>run(async()=>{const result=await call('detail',{id:m.id});go(result.finished||result.pending?'Result':'Exam',{...result,admin})})}>{m.finished?'View detailed result':'Resume test'}</button>
 {admin&&['grant','reset','release'].map((op,i)=>op==='release'&&m.released||op==='reset'&&m.archived?null:<button key={op} onClick={()=>run(async()=>{if(op!=='reset'||confirm('Reset this attempt for eligibility? The result will be kept.')){await call(op,{id:m.id});go(view)}})}>{['Allow retest','Reset attempt','Release result'][i]}</button>)}</div></div>)}
 </>
}
function Papers({data,call,go,run,admin,view}:Props&{admin:boolean,view:string}){
 const papers=data.papers.filter((p:any)=>admin||(!data.attempts.some((m:any)=>m.paper===p.id&&!m.finished)&&status(p,Date.parse(data.now))===(view==='Upcoming Tests'?'Scheduled':'Active')))
 return <>
 {admin&&<div className="line"><button className="primary" onClick={()=>go('Upload Question Paper')}>+ Upload Question Paper</button><button onClick={()=>go('Upload Question Paper',{ai:true})}>Generate Question Paper with AI</button></div>}
 {!papers.length&&<div className="pane">{admin?'No papers saved.':'No mock tests are available right now.'}</div>}
 {papers.map((p:any)=>{
 const b=p.body,s=status(p,Date.parse(data.now))
 return <div key={p.id} className="pane"><small>{b.subject} · {b.chapter} · {admin||s!=='Active'?s:'Available'}</small><h2>{b.title}</h2>
 <p>{b.description}</p><p>{p.count} questions · {b.minutes} minutes · {fmt(b.pos*p.count)} marks · −{fmt(cost(b.neg))} per wrong answer</p>
 {b.start&&<p>Starts {date(b.start)}</p>}{b.end&&<p>Closes {date(b.end)}</p>}
 {admin?<div className="line"><button onClick={()=>go('Upload Question Paper',p)}>Edit questions</button>
 {p.published&&<button onClick={()=>run(async()=>{await call('toggle',{id:p.id,enabled:!p.enabled});go(view)})}>{p.enabled?'Disable':'Enable'} mock test</button>}</div>
 :s==='Active'&&<button className="primary" onClick={()=>go('Instructions',p)}>Start Mock Test</button>}</div>
 })}
 </>
}
function Instructions({item:p,run,call,go}:Props){
 const [ok,set]=useState(false),b=p.body
 return <div className="pane"><h2>{b.title}</h2><p>{p.count} questions · {b.pos*p.count} marks · {b.minutes} minutes</p>
 <p>Correct +{b.pos} · Wrong −{b.neg} · Skipped 0</p>
 <p>Choose one option. Use Save & Next or jump to any number. You can mark questions to revisit. Marked answers are graded.</p>
 <p>Answers save automatically. Check the summary and confirm to submit. Keep a connection so changes reach the server. The clock keeps running when you leave. At the deadline only saved answers count.</p>
 {b.end&&<p>This test closes at {date(b.end)}, even if you begin late.</p>}
 <label><input type="checkbox" checked={ok} onChange={e=>set(e.target.checked)}/> I have read and understood the instructions.</label>
 <button className="primary" disabled={!ok} onClick={()=>run(async()=>go('Exam',await call('begin',{id:p.id})))}>Begin Test</button></div>
}
function Bank({data,go}:Props){
 const [term,search]=useState(''),[chosen,select]=useState<any[]>([])
 const rows=data.papers.flatMap((p:any)=>p.body.rows)
 return <div className="pane"><input type="search" placeholder="Search the question bank" value={term} onChange={e=>search(e.target.value)}/>
 <button disabled={!chosen.length} onClick={()=>go('Upload Question Paper',{selection:chosen})}>Create mock test · {chosen.length}</button>
 {rows.filter((r:any)=>(r.question+r.chapter).toLowerCase().includes(term.toLowerCase())).map((r:any,i:number)=><label key={i}><input type="checkbox" checked={chosen.some(q=>q.question===r.question)} onChange={e=>select(e.target.checked?[...chosen,r]:chosen.filter(q=>q.question!==r.question))}/>{r.question} · {r.correct_answer}</label>)}</div>
}
export default function Portal(){
 const [view,set]=useState(''),[item,put]=useState<any>(),[token,auth]=useState(''),[busy,wait]=useState(false),[error,say]=useState(''),[visible,show]=useState(false)
 const [data,store]=useState<any>({papers:[],attempts:[]}),box=useRef<HTMLDivElement>(null)
 const admin=!!token
 function go(v:string,x?:any){set(v);put(x);say('');show(false);box.current?.scrollTo(0,0)}
 function call(op:string,obj:object={}){return request(op,admin?{...obj,token}:obj)}
 async function run(fn:()=>Promise<unknown>){
 if(busy)return
 wait(true);say('')
 try{await fn()}catch(e:any){say(e.message||'Unable to finish. Try again.')}finally{wait(false)}
 }
 useEffect(()=>{
 function display(e:any){go(e.detail)}
 window.addEventListener('mock-open',display)
 return ()=>window.removeEventListener('mock-open',display)
 },[])
 useEffect(()=>{
 if(!view)return
 const previous=document.body.style.overflow;document.body.style.overflow='hidden'
 return ()=>{document.body.style.overflow=previous}
 },[view])
 useEffect(()=>{
 if(!view||['Admin Login','Change password','Exam','Result','Instructions','Upload Question Paper','Settings'].includes(view)||unavailable)return
 let closed=false
 async function refresh(){
 try{const next=await call(admin?'dashboard':'list');if(!closed)store(next)}
 catch(e:any){if(!closed)say(e.message)}
 }
 void refresh()
 const id=setInterval(refresh,15000)
 window.addEventListener('mock-refresh',refresh)
 return ()=>{closed=true;clearInterval(id);window.removeEventListener('mock-refresh',refresh)}
 },[view,token,item,busy])
 if(!view)return null
 const props={run,call,go,data,item}
 function logout(){run(async()=>{try{await call('logout')}finally{auth('');store({papers:[],attempts:[]});go('')}})}
 const login=['Admin Login','Change password','Settings'].includes(view)
 const student=view==='Mock Tests'?'Available Tests':view
 const menu=admin?adminMenu:studentMenu
 const back=()=>view==='Result'?go(admin?'Student Results':'Previous Results'):view==='Instructions'?go('Mock Tests'):admin?logout():go('')
 return createPortal(<div className={'mock '+(document.querySelector('.dark')?'night':'')} ref={box}>
 <main>
 <div className="bar"><div><small>SANKALP UPSC  /  {admin?'ADMIN':'PRELIMS'} · 1.0.2</small><h1>{view}</h1></div>
 {view!=='Exam'&&<button onClick={back}><ArrowLeft size={16}/>{admin&&view!=='Result'?'Logout':'Back'}</button>}</div>
 {studio&&<small>Private studio · this computer only</small>}
 {unavailable&&<p className="pane" role="status">{warning}</p>}
 {view==="Admin Login"&&!studio&&<Pair/>}
 {busy&&<div className="busy"><LoaderCircle className="animate-spin"/>Working…</div>}
 {error&&<button className="notice" role="alert" onClick={()=>say('')}>{error} ×</button>}
 {view!=='Change password'&&(admin||studentMenu.includes(student))&&<nav>{menu.map(v=><button key={v} aria-pressed={v===student} onClick={()=>go(v)}>{v}</button>)}</nav>}
 {login?<form className="pane signin" onSubmit={e=>{
 e.preventDefault()
 const form=new FormData(e.currentTarget)
 run(async()=>{
 const password=form.get('password')
 if(!admin){
 const s=await call('login',{login:form.get('login'),password})
 auth(s.token);go(s.rotate?'Change password':'Dashboard')
 }else{await call('password',{password});go('Dashboard')}
 })
 }} key={view}>
 <ShieldCheck size={40}/><h2>{admin?'Set a stronger password':'Administrator access'}</h2>
 {!admin?<><p>{studio?'Access your private papers.':'Sign in with your verified owner account before using this screen.'}</p><label>User ID<input required name="login" autoComplete="username" autoCapitalize="off"/></label></>:<p>Use at least 12 characters with upper and lower case letters and a number.</p>}
 <label>{admin?'New password':'Password'}<input type={visible?'text':'password'} required name="password" autoComplete={admin?'new-password':'current-password'}/></label>
 <div className="line"><button type="button" onClick={()=>show(!visible)}>{visible?'Hide':'Show'} password</button><button className="primary" disabled={busy||unavailable}>{admin?'Change password':'Login'}</button></div></form>
 :view==='Upload Question Paper'?<Editor {...props} key={item?.id||'new'}/>
 :view==='Exam'?<Exam {...props}/>:view==='Result'?<Result {...props}/>:view==='Instructions'?<Instructions {...props}/>
 :view==='Question Bank'?<Bank {...props}/>
 :view==='Dashboard'||view==='Performance Analytics'?<><Stats {...props}/>{view==='Dashboard'&&<Papers {...props} view={view} admin/>}</>
 :['Student Results',...studentMenu.slice(2)].includes(student)?<History {...props} admin={admin} view={student}/>
 :<Papers {...props} admin={admin} view={student}/>}
 </main></div>,document.body)
}
