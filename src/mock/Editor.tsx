import {useState} from 'react'
import {UploadCloud, Sparkles} from 'lucide-react'
import {Row,invalid,columns,normalize,clean,sheet,extract,pdf,importRows,applyKey,parseText,letters} from './files'
import {Props,option} from './api'
import {generate} from '../lib/paper'
import {supabase} from '../lib/supabase'
const defaults={title:'',subject:'',chapter:'',description:'',minutes:120,pos:2,neg:'2/3',pass:50,max:1,start:null,end:null,shuffle:false,mix:false,answers:true,explain:true,instant:true,retest:false}
const labels:Record<string,string>={title:'Mock test name',subject:'Subject',chapter:'Chapter',description:'Description',minutes:'Duration in minutes',pos:'Positive marks',neg:'Penalty per wrong answer',pass:'Pass %',max:'Maximum attempts',start:'Starts',end:'Ends',shuffle:'Shuffle questions',mix:'Shuffle options',answers:'Reveal answers after submission',explain:'Show explanations with answers',instant:'Instant result',retest:'Allow retest'}
const local=(val:string)=>val?new Date(Date.parse(val)-new Date(val).getTimezoneOffset()*60000).toISOString().slice(0,16):''
export default function Editor({item,run,call,go,data}:Props){
 const [b,set]=useState<any>(item?.body||{...defaults,subject:item?.selection?.[0]?.subject||""}),[rows,update]=useState<Row[]>(item?.body?.rows||item?.selection||[]),[enabled,enable]=useState(item?.enabled??true)
 const [paste,write]=useState(''),[key,setKey]=useState(''),[status,tell]=useState(''),[omit,skip]=useState<number[]>([])
 const [ai,show]=useState(!!item?.ai),[generated,review]=useState(false),[accepted,accept]=useState(false),[source,material]=useState('')
 const [total,count]=useState('10'),[custom,customize]=useState(15),[level,difficulty]=useState('Mixed'),[language,lang]=useState('English'),[personal,api]=useState('')
 const [suggestion,propose]=useState<{row:Row,answer:string,explanation:string}|null>(null)
 async function suggest(row:Row){
 if(!personal.trim()){
 show(true)
 setTimeout(()=>document.querySelector<HTMLInputElement>('.mock input[autocomplete="off"]')?.focus(),50)
 throw Error('Enter your personal Gemini key in Generate a paper, then request the suggestion again.')
 }
 if(!row.question||letters.some(k=>!option(row,k)))throw Error('Enter a question and four options first.')
 if(!confirm('Send this question and its options to Gemini for an answer suggestion?'))return
 propose(null)
 const material=[row.question,...letters.map(k=>k+') '+option(row,k))].join('\n')
 const raw=await generate(personal.trim(),material,false,new AbortController().signal,
 'Review this MCQ. Respond with only a JSON object with keys answer (one letter A, B, C or D) and explanation (a verifiable reason in the question language). If unclear, ambiguous or uncertain, return an empty object.')
 let result
 try{result=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1))}catch{throw Error('No structured suggestion received. Enter the key manually.')}
 if(!letters.includes(result?.answer)||typeof result.explanation!=='string'||!result.explanation.trim())throw Error('No reliable suggestion. Check the question and enter the answer manually.')
 propose({row,answer:result.answer,explanation:result.explanation.trim()})
 }
 const selected=rows.filter((_,i)=>!omit.includes(i))
 const known=new Set<string>(),bad:number[]=[],dupes:number[]=[]
 rows.forEach((r,i)=>{if(omit.includes(i))return
 const s=normalize(r.question);if(s&&known.has(s))dupes.push(i);known.add(s)
 if(invalid(r))bad.push(i)})
 function load(rs:Row[],file?:string){
 if(!rs.length||rs.length>500)throw Error('Expected 1–500 questions. Check the numbering and format.')
 const first=rs[0]
 update(rs.map((r,i)=>({...clean(r),question_id:r.question_id||String(i+1),subject:r.subject||b.subject,chapter:r.chapter||b.chapter})))
 set({...b,subject:first.subject||b.subject,chapter:new Set(rs.map(r=>r.chapter)).size>1?'Mixed':first.chapter||b.chapter,
 pos:Number(first.positive_marks||b.pos),neg:first.negative_marks||b.neg,file})
 skip([]);tell(rs.length+' questions detected. Check answers and marks before publishing.')
 }
 async function upload(f:File){
 if(!f)return
 tell('Checking file…')
 try{
 const rs=await importRows(f,tell)
 if(!rs.length)throw Error('No questions detected')
 let path
 if(supabase){
 tell('Saving the original privately…')
 path=(await call('file')).path
 const {error}=await supabase.storage.from('sankalp-papers').upload(path,f)
 if(error)throw error
 }
 load(rs,path);review(false)
 }catch(e){tell('Import stopped.');throw e}
 }
 function change(i:number,k:string,v:string){update(rows.map((r,j)=>j===i?{...r,[k]:v}:r))}
 function move(i:number,j:number){
 const copy=rows.slice();[copy[i],copy[j]]=[copy[j],copy[i]];update(copy);skip(omit.map(x=>x===i?j:x===j?i:x))
 }
 const chosen:Row[]=selected.map(r=>({...r,positive_marks:String(b.pos),negative_marks:b.neg}))
 async function save(publish:boolean,bank=false){
 if(!chosen.length||!b.subject.trim()||!b.title.trim())throw Error('Add the title, subject and at least one question.')
 if(dupes.length||publish&&bad.length)throw Error('Resolve highlighted questions before saving.')
 if(generated&&!accepted)throw Error('Confirm your AI review first.')
 if(publish&&!confirm('Publish '+chosen.length+' questions'+(enabled?' and enable the test':' as disabled')+'?'))return
 if(!publish&&item?.published&&!confirm('Move this published test back to drafts?'))return
 await call('save',{body:{...b,rows:chosen},publish,enabled,id:item?.id,revision:item?.revision})
 go(bank?'Question Bank':'Question Papers')
 }
 async function invent(){
 const num=total==='Custom'?custom:+total
 if(!Number.isInteger(num)||num<1||num>500||!personal||!(source||b.chapter))throw Error('Enter material or chapter, a personal Gemini key and a count of 1–500.')
 const rs:Row[]=[]
 while(rs.length<num){
 const size=Math.min(10,num-rs.length)
 tell('Generating '+(rs.length+1)+'–'+(rs.length+size)+' of '+num)
 const prompt='Return only a valid JSON array with '+size+' unique, accurate '+level+' MCQs in '+language+'. Keys: '+columns.slice(1,11).join(', ')+'. difficulty must be Easy, Medium or Hard. correct_answer is A, B, C or D. Provide detailed explanations. Avoid repeating prior questions.'
 const raw=await generate(personal,[b.subject,b.chapter,source,'Avoid these stems',...rs.map(r=>r.question)].join('\n'),true,new AbortController().signal,prompt)
 const part=JSON.parse(raw.slice(raw.indexOf('['),raw.lastIndexOf(']')+1))
 if(!Array.isArray(part)||part.length!==size)throw Error('Unexpected question count. Regenerate.')
 rs.push(...part.map(clean))
 }
 load(rs);review(true);accept(false)
 }
 return <>
 <div className="pane">
 <h2>{item?.id?'Edit paper':'Upload Question Paper'}</h2>
 <div className="line">{['CSV','Excel'].map(x=><button key={x} onClick={()=>run(()=>sheet([],x,'Sample_Question_Upload_Template'))}>{x} template</button>)}
 <button onClick={()=>show(!ai)}><Sparkles size={16}/>Generate Question Paper with AI</button></div>
 <label className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];run(()=>upload(f))}}>
 <UploadCloud/>Choose or drop a CSV, Excel or PDF paper
 <input aria-label="Paper file" type="file" accept=".csv,.xlsx,.pdf" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)run(()=>upload(f))}}/></label>
 <details><summary>Paste questions or enter an answer key</summary>
 <p>Number each question. Put A) to D) on separate lines. Add Answer: B and Explanation: … on new lines. Chapter: and Subject: headings are optional.</p>
 <textarea aria-label="Paste questions" value={paste} onChange={e=>write(e.target.value)}/>
 <button onClick={()=>run(async()=>load(parseText(paste)))}>Read questions</button>
 <label>Answer key PDF or text<input aria-label="Answer file" type="file" accept=".pdf,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)run(async()=>{const s=await extract(f,tell);setKey(s);update(applyKey(rows,s));tell('Key applied by question ID. Check each answer.')})}}/></label>
 <textarea placeholder="1 A&#10;2 C" value={key} onChange={e=>setKey(e.target.value)}/>
 <button onClick={()=>run(async()=>update(applyKey(rows,key)))}>Apply key</button>
 </details>
 {ai&&<section className="pane"><h3>Generate a paper</h3>
 <p>Only the entered material and chapter will go to Gemini using your personal key. OCR reads English scans on this device.</p>
 <label>Personal Gemini API key<input type="password" autoComplete="off" value={personal} onChange={e=>api(e.target.value)}/></label>
 {['Textbook image or PDF','Scan textbook page'].map((x,i)=><label key={x}>{x}<input type="file" accept={i?'image/*':'image/*,.pdf'} capture={i?'environment':undefined} onChange={e=>{const f=e.target.files?.[0];if(f)run(async()=>{const text=await extract(f,tell);material(v=>v+'\n'+text);tell('Material added')})}}/></label>)}
 <textarea placeholder="Topic or study material" value={source} onChange={e=>material(e.target.value)}/>
 <div className="gridm"><label>Count<select value={total} onChange={e=>count(e.target.value)}>{[10,20,25,50,75,100,'Custom'].map(n=><option key={n}>{n}</option>)}</select></label>
 {total==='Custom'&&<label>Custom count<input type="number" value={custom} onChange={e=>customize(+e.target.value)}/></label>}
 <label>Difficulty<select value={level} onChange={e=>difficulty(e.target.value)}>{['Easy','Medium','Hard','Mixed','UPSC Standard'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Language<input value={language} onChange={e=>lang(e.target.value)}/></label></div>
 <button className="primary" onClick={()=>run(invent)}>{generated?'Regenerate':'Generate'}</button>
 </section>}
 <p role="status">{status}</p></div>
 <div className="pane"><h2>Test settings</h2>
 <div className="gridm">{Object.keys(defaults).map(k=>{
 const v=b[k],type=['start','end'].includes(k)?'datetime-local':typeof v==='boolean'?'checkbox':['pass','max','minutes','pos'].includes(k)?'number':'text'
 return <label key={k}>{labels[k]}<input type={type} checked={type==='checkbox'?v:undefined} value={type==='datetime-local'?local(v):type==='checkbox'?undefined:v} onChange={e=>set({...b,[k]:type==='checkbox'?e.target.checked:type==='number'?+e.target.value:type==='datetime-local'?e.target.value?new Date(e.target.value).toISOString():null:e.target.value})}/></label>
 })}<label>Number of questions<input type="number" min={1} max={rows.length} value={selected.length} onChange={e=>skip(rows.map((_,i)=>i).slice(Math.max(0,+e.target.value)))}/></label></div>
 <button onClick={()=>update(rows.map(r=>({...r,chapter:r.chapter||b.chapter,subject:r.subject||b.subject})))}>Fill missing subject and chapter</button>
 <p>Paper settings override row marks. The default penalty is exactly 2/3. Unanswered questions score zero.</p></div>
 <div className="pane"><h2>Question paper preview</h2>
 <strong>{selected.length} selected · {b.pos*selected.length} marks · {b.minutes} min · +{b.pos} / −{b.neg}</strong>
 <p>{rows.length} detected · {dupes.length} duplicates · {bad.length} invalid</p>
 <div className="line"><button onClick={()=>skip([])}>Select all</button>
 <button onClick={()=>skip([...new Set([...omit,...dupes])])}>Skip duplicates</button>
 {['CSV','Excel','PDF'].map(x=><button key={x} onClick={()=>run(()=>x==='PDF'?pdf(b.title,chosen.flatMap((r,i)=>[(i+1)+'. '+r.question,...letters.map(k=>k+') '+option(r,k))])):sheet(chosen,x))}>Download {x}</button>)}</div>
 {rows.map((r,i)=><details className={bad.includes(i)||dupes.includes(i)?'problem':''} key={i}>
 <summary>{i+1} · {omit.includes(i)?'Excluded · ':dupes.includes(i)?'Duplicate · ':bad.includes(i)?'Invalid · ':''}{r.question||'New question'}</summary>
 <div className="line"><input aria-label={'Select '+(i+1)} type="checkbox" checked={!omit.includes(i)} onChange={()=>skip(omit.includes(i)?omit.filter(x=>x!==i):[...omit,i])}/>Include
 <button disabled={!i} onClick={()=>move(i,i-1)}>↑ Up</button><button disabled={i===rows.length-1} onClick={()=>move(i,i+1)}>↓ Down</button>
 <button onClick={()=>{update(rows.filter((_,j)=>i!==j));skip(omit.filter(x=>x!==i).map(x=>x>i?x-1:x))}}>Delete</button></div>
 <div className="gridm">{columns.slice(0,11).map(k=><label key={k}>{k.replace('_',' ')}
 {['difficulty','correct_answer'].includes(k)?<select value={r[k]} onChange={e=>change(i,k,e.target.value)}><option value="">Select</option>{(k==='difficulty'?['Easy','Medium','Hard']:letters).map(v=><option key={v}>{v}</option>)}</select>:<textarea value={r[k]} onChange={e=>change(i,k,e.target.value)}/>}</label>)}</div>
 {!r.correct_answer&&<button onClick={()=>run(()=>suggest(r))}>Suggest answer with AI</button>}
 {suggestion?.row===r&&<aside className="pane">
 <h3>Review Gemini suggestion</h3><b>{suggestion.answer}) {option(r,suggestion.answer)}</b>
 <p>{suggestion.explanation}</p><p>Check the source before accepting. Your answer key is unchanged until you confirm.</p>
 <div className="line"><button onClick={()=>propose(null)}>Discard suggestion</button>
 <button className="primary" onClick={()=>{
 update(rows.map(q=>q===r?{...q,correct_answer:suggestion.answer,explanation:q.explanation||suggestion.explanation}:q))
 propose(null)
 }}>Confirm reviewed answer</button></div></aside>}
 </details>)}
 <button onClick={()=>{update([...rows,clean({question_id:String(rows.length+1),subject:b.subject,chapter:b.chapter,difficulty:'Medium'})]);setTimeout(()=>{const d=document.querySelector<HTMLDetailsElement>('.mock details:last-of-type:last-child')||Array.from(document.querySelectorAll<HTMLDetailsElement>('.mock details')).pop();if(d){d.open=true;d.scrollIntoView()}},50)}}>+ Add question</button>
 {generated&&<label><input type="checkbox" checked={accepted} onChange={e=>accept(e.target.checked)}/>I reviewed every AI question, answer and explanation.</label>}
 <label><input type="checkbox" checked={enabled} onChange={e=>enable(e.target.checked)}/>Enable mock test on publication</label>
 <div className="line"><button onClick={()=>run(()=>save(false))}>Save as Draft</button><button onClick={()=>run(()=>save(false,true))}>Save to Question Bank</button>
 <button className="primary" onClick={()=>run(()=>save(true))}>Publish Mock Test</button></div></div>
 </>
}
