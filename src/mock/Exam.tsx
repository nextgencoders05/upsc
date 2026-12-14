import {useState,useRef,useEffect} from 'react'
import {Props,fmt,option,cost,date,request} from './api'
import {letters,pdf,Row} from './files'
const clock=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':')
const colors=['Not visited','Not answered','Answered','Marked for review','Answered and marked']
export function Exam({item:m,go}:Props){
 const b=m.body,rows:Row[]=b.rows,n=rows.length,key='sankalp.attempt.'+m.id
 const saved=JSON.parse(localStorage.getItem(key)||'null')
 const init=saved?.rev===m.rev?saved.r:m.responses
 const [r,set]=useState<any>({index:0,picks:{},marks:{},...init,visited:{...init.visited,[init.index||0]:true}})
 const i=r.index,q=rows[i]
 const state=useRef({r,rev:m.rev,dirty:saved?.rev===m.rev||!m.responses.visited,busy:false,ending:false,ended:false,conflict:false})
 const [message,say]=useState(''),[confirm,ask]=useState(false),[locked,lock]=useState(false)
 const [deadline]=useState(()=>Date.now()+Date.parse(m.deadline)-Date.parse(m.now))
 const left=()=>Math.max(0,Math.ceil((deadline-Date.now())/1000))
 const [seconds,tick]=useState(left)
 function persist(){
 const s=state.current
 try{localStorage.setItem(key,JSON.stringify({r:s.r,rev:s.rev}))}catch{say('Device storage full. Keep the test open.')}
 }
 async function send(end=false){
 const s=state.current
 if(end){s.ending=true;lock(true)}
 if(s.busy||s.ended||s.conflict||(!s.dirty&&!s.ending))return
 s.busy=true
 const snap=s.r
 try{
 const res=await request(s.ending?'submit':'sync',{id:m.id,rev:s.rev,responses:snap})
 if(res.finished||res.pending){s.ended=true;localStorage.removeItem(key);go('Result',res);return}
 s.rev=res.rev;s.dirty=s.r!==snap;persist();say(s.dirty?'Saving…':'Saved')
 }catch(e:any){
 if(e.message.includes('Another device')){s.conflict=true;lock(true);say(e.message)}
 else say('Waiting for connection. Retrying… '+e.message)
 }finally{s.busy=false}
 }
 useEffect(()=>{
 persist()
 const t=setInterval(()=>{const sec=left();tick(sec);void send(!sec)},650)
 const flush=()=>void send(!left())
 window.addEventListener('online',flush);document.addEventListener('visibilitychange',flush)
 return ()=>{clearInterval(t);window.removeEventListener('online',flush);document.removeEventListener('visibilitychange',flush)}
 },[])
 function change(patch:object,j=i){
 if(locked||!left())return
 const index=Math.max(0,Math.min(n-1,j)),next={...r,...patch,index,visited:{...r.visited,[index]:true}}
 state.current.r=next;state.current.dirty=true;set(next);persist();say('Saving…')
 }
 const answered=Object.keys(r.picks).length,marked=Object.values(r.marks).filter(Boolean).length
 const summary=<p>{n} total · {answered} answered · {n-answered} unanswered · {marked} marked for review · {n-Object.keys(r.visited).length} not visited</p>
 const palette=<><div className="palette">{rows.map((_,j)=><button key={j} disabled={locked} className={'dot d'+(r.marks[j]?r.picks[j]?4:3:r.picks[j]?2:r.visited[j]?1:0)} aria-current={i===j} onClick={()=>{ask(false);change({},j)}}>{j+1}</button>)}</div>
 <div className="line">{colors.map((x,k)=><small key={x}><i className={'dot d'+k}/>{x}</small>)}</div></>
 return <>
 <div className="line examclock"><b>Question {i+1} / {n}</b><strong>{clock(seconds)}</strong><small>{message}</small></div>
 {confirm?<div className="pane" role="dialog"><h2>Submit your test?</h2>{summary}<p>Marked answers count. Submission is final.</p>
 <div className="line"><button disabled={locked} onClick={()=>ask(false)}>Continue test</button><button className="primary" disabled={locked} onClick={()=>send(true)}>Confirm submission</button></div>{palette}</div>:
 <div className="examgrid"><div className="pane"><h2>{q.question}</h2>
 {letters.map(k=><button key={k} disabled={locked} aria-pressed={r.picks[i]===k} className="choice" onClick={()=>change({picks:{...r.picks,[i]:k}})}><b>{k}</b>{option(q,k)}</button>)}
 <div className="line"><button onClick={()=>change({},i-1)} disabled={!i}>Previous</button>
 <button onClick={()=>{const picks={...r.picks};delete picks[i];change({picks})}}>Clear Response</button>
 <button onClick={()=>change({marks:{...r.marks,[i]:!r.marks[i]}})}>{r.marks[i]?'Unmark':'Mark for Review'}</button>
 <button onClick={()=>change({marks:{...r.marks,[i]:true}},i+1)}>Review & Next</button>
 <button className="primary" onClick={()=>change({marks:{...r.marks,[i]:false}},i+1)}>Save & Next</button></div></div>
 <div className="pane"><h3>Question navigator</h3>{summary}<button disabled={locked} className="primary" onClick={()=>{ask(true);document.querySelector('.mock')?.scrollTo(0,0)}}>Submit Test</button>{palette}</div></div>}
 <button onClick={async()=>{await send();go('Mock Tests')}}>Leave and resume later</button>
 </>
}
export function Result({item:m,go,run,call}:Props&{admin?:boolean}){
 const [filter,select]=useState('All')
 const [stars,star]=useState<number[]>(m.bookmarks||[])
 if(m.pending)return <div className="pane">Test submitted. Your result will appear when released by the administrator.</div>
 const b=m.body,r=m.result,rows:Row[]=b.rows,show=!!rows[0].correct_answer,picks=m.responses.picks||{}
 const elapsed=Math.floor((Date.parse(m.finished)-Date.parse(m.started))/1000)
 const stats:Record<string,string|number>={'Total questions':rows.length,'Correct':r.correct,'Incorrect':r.wrong,'Skipped':r.skip,'Positive marks':fmt(r.positive),'Penalty':fmt(r.negative),'Accuracy':fmt(r.accuracy)+'%','Percentage':fmt(r.percentage)+'%','Time taken':clock(elapsed),'Average per question':fmt(elapsed/rows.length)+' s'}
 const chapters=[...new Set(rows.map(q=>q.chapter))].map(c=>{
 const list=rows.map((q,i)=>({q,i})).filter(x=>x.q.chapter===c)
 const hits=list.filter(({q,i})=>show?picks[i]===q.correct_answer:!!picks[i]).length
 return {c,hits,n:list.length}
 })
 function review(q:Row,i:number){
 const a=picks[i],k=q.correct_answer
 return [(i+1)+'. '+q.question,...letters.map(x=>x+') '+option(q,x)),'Your answer · '+(a||'Skipped'),...(show?['Correct · '+k+'    Marks '+(!a?'0':a===k?'+'+b.pos:'−'+fmt(cost(b.neg))),q.explanation||'']:[])]
 }
 const meta=m.student+' · Attempt '+m.serial+' · '+date(m.started)+' – '+date(m.finished)
 const title=fmt(r.score)+' / '+fmt(r.maximum)+' · '+(r.passed?'Passed':'Failed')
 return <>
 <div className="pane"><h2>{b.title}</h2><p>{meta}</p>
 <div className="line"><svg width="98" height="98" viewBox="0 0 100 100"><circle cx="50" cy="50" r="43" fill="none" stroke="#94a3b844" strokeWidth="9"/><circle cx="50" cy="50" r="43" fill="none" stroke="#0fb290" strokeWidth="9" pathLength="100" strokeDasharray={r.accuracy+' 100'} transform="rotate(-90 50 50)"><animate attributeName="stroke-dasharray" from="0 100" to={r.accuracy+' 100'} dur=".7s"/></circle><text x="50" y="54" fill="currentColor" textAnchor="middle" fontSize="14">{fmt(r.accuracy)}%</text></svg>
 <h2>{title}</h2><button onClick={()=>run(()=>pdf(b.title,[meta,title,...Object.entries(stats).map(([k,v])=>k+'  '+v),...chapters.map(x=>x.c+'  '+x.hits+'/'+x.n+(show?' correct':' attempted')),...rows.flatMap(review)]))}>Download Result PDF</button></div>
 <div className="gridm">{Object.entries(stats).map(([k,v])=><p key={k}>{k}<strong>{v}</strong></p>)}</div>
 <h3>Chapter performance · {show?'correct':'attempted'}</h3>
 {chapters.map(x=><div key={x.c}>{x.c} · {x.hits}/{x.n}<progress value={x.hits} max={x.n}/></div>)}</div>
 <div className="pane"><h2>Answer sheet</h2>
 <div className="line">{['All',...show?['Correct','Wrong']:[],'Unattempted','Marked','Bookmarks'].map(v=><button key={v} aria-pressed={filter===v} onClick={()=>select(v)}>{v}</button>)}
 {!m.admin&&show&&r.wrong>0&&<button onClick={()=>run(async()=>{if(confirm('Begin a timed practice attempt with your wrong answers?'))go('Exam',await call('retry',{id:m.id}))})}>Retry Wrong Questions</button>}</div>
 {rows.map((q,i)=>{
 const a=picks[i],hit=q.correct_answer===a
 if(filter!=='All'&&!({Marked:m.responses.marks?.[i],Bookmarks:stars.includes(i),Unattempted:!a,Correct:hit,Wrong:a&&!hit} as any)[filter])return null
 return <section key={i}><h3>{i+1}. {q.question}</h3>{letters.map(k=><p key={k} className={show&&k===q.correct_answer?'good':show&&k===a?'bad':''}>{k}) {option(q,k)}</p>)}
 {review(q,i).slice(5).map((x,j)=><p key={j}>{x}</p>)}
 {!m.admin&&<button onClick={()=>run(async()=>star((await call('bookmark',{id:m.id,idx:i})).bookmarks))}>{stars.includes(i)?'Remove bookmark':'Bookmark question'}</button>}</section>
 })}</div></>
}
