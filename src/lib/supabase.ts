import {createClient} from '@supabase/supabase-js';
import type {Achievement, AdminRewardSettings, Chapter, DailyActivity, Question, StudyPlanTask, TestAttempt, TestItem} from '../types/database';
import {connection} from './connection';

const url = import.meta.env.VITE_SUPABASE_URL || connection.url;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || connection.key;
export const supabase = url && key ? createClient(url, key, {
  auth:{storageKey:'sankalp-auth-'+new URL(url).hostname, persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
}) : null;

export type Progress = {
  completedChapterIds:string[], bookmarkedChapterIds:string[], revisionCounts:Record<string,number>,
  dailyActivities:DailyActivity[], achievements:Achievement[], testAttempts:TestAttempt[],
  studyPlanTasks:StudyPlanTask[], dailyTargetMinutes:number, darkMode:boolean
};
export type Catalog = {chapters:Chapter[], questions:Question[], tests:TestItem[], rewardSettings:AdminRewardSettings};
export type Account = {
  status:'admin'|'approved'|'device', id:string, name:string, year:number,
  progress:Partial<Progress>, revision:number, catalog:{contents:Partial<Catalog>,revision:number}
};
export async function portal<T>(op:string,payload:object={}):Promise<T> {
  if(!supabase) throw Error('Cloud account required');
  const {data,error}=await supabase.rpc('sankalp_portal',{op,payload});
  if(error) throw Error(error.message);
  return data as T;
}
const formatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
export const ist = (d=new Date()) => formatter.format(d);
export function offset(day:string,n:number) {
  return new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
}
export function streak(activities:DailyActivity[],today:string) {
  const dates=Array.from(new Set(activities.map(a=>a.activity_date_ist))).sort();
  let run=0,longest=0,last='';
  for(const date of dates){
    run=last && offset(last,1)===date ? run+1 : 1;
    longest=Math.max(run,longest);
    last=date;
  }
  return {current_streak:last>=offset(today,-1)?run:0,longest_streak:longest,
    active_dates_ist:dates,last_activity_date_ist:last,total_xp:activities.reduce((s,a)=>s+a.xp_earned,0)};
}
