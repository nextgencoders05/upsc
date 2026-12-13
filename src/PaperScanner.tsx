import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import type { Question } from './types/database';
import { generate, readPage } from './lib/paper';

const primary = 'inline-flex justify-center items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4 py-3 rounded-xl disabled:opacity-50';
const field = 'block w-full bg-transparent border border-slate-300 dark:border-slate-600 rounded-xl p-3 mt-2 font-normal';
const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export default function PaperScanner({questions}: {questions: Question[]}) {
  const [paper, setPaper] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const matches = questions.filter(q => q.is_published && q.question_text.trim()
    && normalize(paper).includes(normalize(q.question_text)));

  function edit(value: string) {
    setPaper(value);
    setError('');
    setResult('');
  }

  async function run(file?: File, practice = false) {
    const controller = new AbortController();
    job.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 90000);
    setBusy(file ? 'Reading page…' : 'Generating…');
    setError('');
    setResult('');
    try {
      if (file) {
        if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo under 20 MB.');
        const text = await readPage(file, controller.signal).catch(() => '');
        if (!text) throw new Error('Could not read this page. Try a clearer JPG or PNG, or paste the text.');
        edit([paper.trim(), text].filter(Boolean).join('\n\n'));
      } else {
        setResult(await generate(key.trim(), paper.trim(), practice, controller.signal));
      }
    } catch (e) {
      setError(controller.signal.aborted ? 'Request stopped. Try a smaller section.' :
        e instanceof Error ? e.message : 'Please try again.');
    } finally {
      clearTimeout(timer);
      setBusy('');
    }
  }

  return <section className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 p-5 md:p-8 space-y-5 text-sm">
    <h1 className="font-extrabold text-2xl">Scan question paper</h1>
    <p>Photograph one printed English page at a time in good light. Each scan adds text below. Photos stay on this device. Check numbers, formulas and options carefully.</p>
    <fieldset disabled={!!busy} className="flex flex-wrap gap-3">
      {['Open camera', 'Upload photo'].map((label,i) =>
        <label key={label} className={primary + ' cursor-pointer focus-within:ring-4'}>
          {i ? <ImagePlus size={18}/> : <Camera size={18}/>} {label}
          <input type="file" className="sr-only" accept="image/*" capture={i ? undefined : 'environment'}
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void run(file);
            }}/>
        </label>)}
    </fieldset>
    <label className="block font-semibold">Review or paste questions
      <textarea rows={8} className={field} disabled={!!busy} value={paper}
        placeholder="Scanned questions appear here…" onChange={e => edit(e.target.value)}/>
    </label>
    <button disabled={!!busy} className="underline" onClick={() => {edit(''); setKey('');}}>Clear paper and key</button>
    {matches.length > 0 && <div className="space-y-3">
      <h2 className="font-bold">Matching answers from the study bank</h2>
      {matches.map(q => <details key={q.id}>
        <summary className="cursor-pointer">{q.question_text}</summary>
        <p className="font-bold">{[q.option_a,q.option_b,q.option_c,q.option_d]['ABCD'.indexOf(q.correct_option)]}</p>
        <p>{q.explanation}</p>
      </details>)}
    </div>}
    <div className="bg-indigo-50 dark:bg-slate-800 p-4 rounded-xl space-y-4">
      <h2 className="font-bold text-lg">AI study tools</h2>
      <p>Exact study bank matches appear automatically. For other questions or a new quiz, use your own
        {' '}<a className="underline" target="_blank" rel="noreferrer" href="https://aistudio.google.com/apikey">Gemini API key</a>.
        Generating sends the reviewed text to Google and may use paid quota. Remove personal details first. The app forgets the key when you leave this tab.</p>
      <label className="block font-semibold">Gemini API key
        <input type="password" autoComplete="off" className={field} value={key} disabled={!!busy} onChange={e => setKey(e.target.value)}/>
      </label>
      <div className="flex flex-wrap gap-3">
        {['Generate answers','Generate 5 practice questions'].map((label,i) =>
          <button key={label} disabled={!!busy || !paper.trim() || !key.trim()} className={primary}
            onClick={() => void run(undefined, !!i)}>{label}</button>)}
      </div>
    </div>
    <div role="status">{busy}</div>
    {error && <p role="alert" className="text-red-600 dark:text-red-300">{error}</p>}
    {result && <article className="space-y-3" aria-live="polite">
      <h2 className="font-bold">AI response · Verify with your study material</h2>
      <p className="whitespace-pre-wrap break-words">{result}</p>
    </article>}
  </section>;
}
