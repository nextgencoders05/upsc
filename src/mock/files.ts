import Papa from 'papaparse'
import {readPage} from '../lib/paper'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export const columns='question_id,subject,chapter,difficulty,question,option_a,option_b,option_c,option_d,correct_answer,explanation,positive_marks,negative_marks'.split(',')
export const letters=['A','B','C','D']
export type Row=Record<string,string>
export const normalize=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ')
export const clean=(r:Row):Row=>Object.fromEntries(columns.map(c=>[c,String(r[c]??'').trim()]))
export function invalid(r:Row){
 return !columns.slice(0,11).every(k=>r[k]?.trim())||!letters.includes(r.correct_answer)||!['Easy','Medium','Hard'].includes(r.difficulty)||new Set(columns.slice(5,9).map(k=>normalize(r[k]))).size<4
}
export function download(name:string,blob:Blob){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export function csv(data:unknown[][],name:string){
 download(name+'.csv',new Blob(['\uFEFF',Papa.unparse(data,{escapeFormulae:true})],{type:'text/csv'}))
}
export async function sheet(rows:Row[],format:string,name='Question_Paper'){
 const data=[columns,...rows.map(r=>columns.map(c=>r[c]))]
 if(format==='CSV')return csv(data,name)
 const {Workbook}=await import('exceljs')
 const book=new Workbook(),s=book.addWorksheet('Questions')
 s.addRows(data);s.views=[{state:'frozen',ySplit:1}]
 s.columns.forEach((col,i)=>col.width=i===4||i===10?65:24)
 s.getRow(1).font={bold:true}
 download(name+'.xlsx',new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
}
export async function pdf(title:string,lines:string[]){
 const {jsPDF}=await import('jspdf')
 const doc=new jsPDF()
 let y=17
 for(const [i,line] of [title,...lines].entries()){
 doc.setFontSize(i?11:16);doc.setTextColor(25,52,92)
 for(const l of doc.splitTextToSize(line,177)){
 if(y>278){doc.addPage();y=18}
 doc.text(l,16,y);y+=6
 }
 y+=i?2:6
 }
 download('Sankalp.pdf',doc.output('blob'))
}
export async function extract(file:File,progress:(s:string)=>void){
 if(file.size>31457280)throw Error('Maximum file size is 30 MB')
 if(file.type.startsWith('image/'))return readPage(file,new AbortController().signal)
 if(!/\.pdf$/i.test(file.name))return file.text()
 const lib=await import('pdfjs-dist')
 lib.GlobalWorkerOptions.workerSrc=pdfWorker
 const doc=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
 let text=''
 try{
 for(let i=1;i<=doc.numPages;i++){
 progress('Reading page '+i+' / '+doc.numPages)
 const page=await doc.getPage(i)
 let line='',last=0,part=''
 for(const x of (await page.getTextContent()).items){
 if(!('str' in x)||!x.str.trim())continue
 if(Math.abs(last-x.transform[5])>3){part+=line+'\n';line=''}
 last=x.transform[5];line+=(line?' ':'')+x.str.trim()
 }
 part=(part+line).trim()
 if(part.length<24){
 progress('English OCR · page '+i+' / '+doc.numPages)
 const canvas=document.createElement('canvas'),viewport=page.getViewport({scale:Math.min(3,2300/Math.max(...page.view.slice(2)))})
 canvas.width=viewport.width;canvas.height=viewport.height
 await page.render({canvasContext:canvas.getContext('2d')!,viewport}).promise
 const blob=await new Promise<Blob>((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('Cannot render page'))))
 part=await readPage(new File([blob],'scan.png',{type:'image/png'}),new AbortController().signal)
 }
 if(/^S A N K A L P/.test(part)){
 if(i===1)continue
 const ls=part.split('\n')
 part='Chapter: '+ls[1]+'\nSubject: History\n'+ls.slice(2).filter(l=>!l.startsWith('INDIA AND THE CONTEMPORARY WORLD')).join('\n')
 }
 text+=part+'\n'
 }
 return text
 }finally{await doc.destroy()}
}
export function parseText(text:string){
 const rows:Row[]=[]
 let subject='',chapter=''
 for(const block of text.replace(/\r/g,'').split(/(?=^(?:Chapter|Subject)\s*:)/gim)){
 const top=block.match(/^(Chapter|Subject)\s*:\s*(.*)/i)
 if(top){if(top[1].toLowerCase()==='chapter')chapter=top[2].trim();else subject=top[2].trim()}
 const parts=block.split(/^\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,4})(?:[.):\-]\s*|(?<=\d{3})\s+)/gim)
 for(let i=1;i<parts.length;i+=2){
 const body=parts[i+1].trim(),fields=body.split(/(?:^|\n)\s*(?:\(?([A-D])\s*[.)]|(Answer|Correct Answer|Explanation|Difficulty)\s*[:\-])\s*/gi)
 const r:Row={question_id:parts[i],subject,chapter,question:fields[0].trim().replace(/\s+/g,' '),difficulty:'Medium'}
 for(let j=1;j<fields.length;j+=3){
 const key=fields[j]?'option_'+fields[j].toLowerCase():/answer/i.test(fields[j+1])?'correct_answer':fields[j+1].toLowerCase()
 r[key]=fields[j+2].trim().replace(/\s+/g,' ')
 }
 rows.push(clean(r))
 }
 }
 return rows
}
export function applyKey(rows:Row[],text:string){
 const keys=new Map<string,Row>()
 const parts=text.replace(/\r/g,'').split(/(?:^|\n|,)\s*(?:Q\.?)?([A-Z]*\d+)[\s.):\-]+(?:Answer\s*:?\s*)?\(?([A-D])\b/gi)
 const id=(s:string)=>s.replace(/^0+(?=\d)/,'')
 for(let i=1;i<parts.length;i+=3){
 const k=id(parts[i])
 if(keys.has(k))throw Error('Repeated key for '+k)
 keys.set(k,{correct_answer:parts[i+1].toUpperCase(),explanation:parts[i+2].split(/Chapter:/i)[0].split(/Explanation\s*:/i)[1]?.trim().replace(/\s+/g,' ')||''})
 }
 if(!keys.size)throw Error('Use a numbered key, one line per answer, e.g. 1 A')
 return rows.map(r=>{
 const v=keys.get(id(r.question_id))
 return v?{...r,correct_answer:v.correct_answer,explanation:v.explanation||r.explanation}:r
 })
}
export async function importRows(file:File,progress:(s:string)=>void){
 if(file.size>31457280)throw Error('Maximum file size is 30 MB')
 if(/\.pdf$/i.test(file.name))return parseText(await extract(file,progress))
 let matrix:string[][]=[]
 if(/\.xlsx$/i.test(file.name)){
 const {Workbook}=await import('exceljs')
 const book=new Workbook()
 await book.xlsx.load(await file.arrayBuffer())
 book.worksheets[0].eachRow(row=>matrix.push(Array.from({length:row.cellCount},(_,i)=>row.getCell(i+1).text)))
 }else if(/\.csv$/i.test(file.name)){
 const result=Papa.parse<string[]>(await file.text(),{skipEmptyLines:'greedy'})
 if(result.errors.length)throw Error(result.errors[0].message)
 matrix=result.data
 }else throw Error('Choose a CSV, XLSX or PDF file.')
 const header=matrix.shift()?.map(k=>k.trim().toLowerCase())
 if(!header||!columns.every(k=>header.includes(k)))throw Error('Missing columns. Use the upload template.')
 return matrix.map(line=>clean(Object.fromEntries(header.map((c,i)=>[c,line[i]]))))
}
