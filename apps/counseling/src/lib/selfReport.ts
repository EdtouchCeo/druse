/*
 * 학교생활종합 보고서 — 학생이 직접 쓰는 양식의 구조와 파일.
 *
 * 처리 경계
 * - 학생이 쓴 내용은 학생의 브라우저에만 있다. 이 양식은 어떤 서버로도 보내지 않는다.
 * - 학생은 '담임 선생님께 보낼 파일'(.drsr, JSON)로 저장해 직접 전달한다. 담임은 전략실의 학생부 분석 화면에서 그 파일을 올린다.
 * - 성적은 이 양식에 없다. 담임이 분석할 때 따로 넣는다.
 * - 판 번호(version)를 파일에 적어, 양식이 바뀌어도 옛 파일을 읽을 수 있게 한다.
 */
export const SELF_REPORT_FORMAT='daeryun-self-report'
export const SELF_REPORT_VERSION=1
export const SELF_REPORT_EXT='.drsr'

export const AREAS=['자율·자치활동','동아리활동','진로활동','봉사활동'] as const
export const OUTPUTS=['보고서','발표','수행평가','작품·제작물','기타'] as const

export interface Basic {grade:number|null;classNo:string;number:string;name:string;major1:string;major2:string;motive:string}
export interface Course {grade:number;semester:number;area:string;subject:string;credits:string;focus:boolean}
export interface Inquiry {grade:number;semester:number;subject:string;topic:string;motive:string;did:string;result:string;revised:string;output:string;next:string}
export interface Activity {area:string;grade:number;name:string;period:string;role:string;did:string;learned:string}
export interface Book {title:string;subject:string;note:string}
export interface SelfReport {
 format:typeof SELF_REPORT_FORMAT;version:number;savedAt:string
 basic:Basic
 courses:Course[];coursePlan:string;courseMissed:string
 inquiries:Inquiry[]
 activities:Activity[]
 books:Book[]
 community:{roles:string;helping:string}
 reflection:{strengths:string[];gaps:string[];habits:string}
 plan:{todo:string;ask:string}
}

/** 칸마다의 글자 수 한도. 모두 채워도 분석 요청 한도(16만 자)를 넘지 않게 잡았다. */
export const LIMITS={
 short:40,title:60,motive:300,coursePlan:200,
 inquiryMotive:300,inquiryDid:600,inquiryResult:400,inquiryRevised:300,inquiryNext:200,
 activityDid:400,activityLearned:300,bookNote:200,community:300,point:100,habits:300,plan:300,
} as const
export const MAX_ROWS={courses:80,inquiries:16,activities:24,books:30} as const

export const emptyCourse=(grade=1,semester=1):Course=>({grade,semester,area:'',subject:'',credits:'',focus:false})
export const emptyInquiry=(grade=1,semester=1):Inquiry=>({grade,semester,subject:'',topic:'',motive:'',did:'',result:'',revised:'',output:'',next:''})
export const emptyActivity=(grade=1):Activity=>({area:AREAS[0],grade,name:'',period:'',role:'',did:'',learned:''})
export const emptyBook=():Book=>({title:'',subject:'',note:''})
export function emptySelfReport():SelfReport{
 return {
  format:SELF_REPORT_FORMAT,version:SELF_REPORT_VERSION,savedAt:'',
  basic:{grade:null,classNo:'',number:'',name:'',major1:'',major2:'',motive:''},
  courses:[],coursePlan:'',courseMissed:'',inquiries:[],activities:[],books:[],
  community:{roles:'',helping:''},reflection:{strengths:['','',''],gaps:['','',''],habits:''},plan:{todo:'',ask:''},
 }
}

export class SelfReportError extends Error {constructor(message:string){super(message);this.name='SelfReportError'}}

const text=(v:unknown,max:number)=>(typeof v==='string'?v.replace(/\r\n?/g,'\n').trim():'').slice(0,max)
const int=(v:unknown,min:number,max:number,fallback:number)=>{const n=Number(v);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback}
const rows=<T>(v:unknown,max:number,map:(x:Record<string,unknown>)=>T,keep:(x:T)=>boolean):T[]=>(Array.isArray(v)?v:[]).filter(x=>x&&typeof x==='object').map(x=>map(x as Record<string,unknown>)).filter(keep).slice(0,max)
const three=(v:unknown)=>{const list=(Array.isArray(v)?v:[]).map(x=>text(x,LIMITS.point));return [list[0]||'',list[1]||'',list[2]||'']}

/**
 * 어떤 값이 들어와도 양식 구조에 맞는 보고서로 바꾼다. 글자 수 한도를 넘는 글은 자르고, 모든 칸이 빈 줄은 버린다.
 * 파일을 읽을 때와 저장할 때 모두 이 함수를 거친다.
 */
export function normalizeSelfReport(raw:unknown):SelfReport{
 const r=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>
 const o=(v:unknown)=>(v&&typeof v==='object'?v:{}) as Record<string,unknown>
 const basic=o(r.basic),community=o(r.community),reflection=o(r.reflection),plan=o(r.plan)
 const grade=Number(basic.grade)
 return {
  format:SELF_REPORT_FORMAT,version:SELF_REPORT_VERSION,savedAt:text(r.savedAt,40),
  basic:{grade:[1,2,3].includes(grade)?grade:null,classNo:text(basic.classNo,4),number:text(basic.number,4),name:text(basic.name,20),major1:text(basic.major1,LIMITS.short),major2:text(basic.major2,LIMITS.short),motive:text(basic.motive,LIMITS.motive)},
  courses:rows(r.courses,MAX_ROWS.courses,x=>({grade:int(x.grade,1,3,1),semester:int(x.semester,1,2,1),area:text(x.area,20),subject:text(x.subject,30),credits:text(x.credits,3),focus:x.focus===true}),c=>!!c.subject),
  coursePlan:text(r.coursePlan,LIMITS.coursePlan),courseMissed:text(r.courseMissed,LIMITS.coursePlan),
  inquiries:rows(r.inquiries,MAX_ROWS.inquiries,x=>({grade:int(x.grade,1,3,1),semester:int(x.semester,1,2,1),subject:text(x.subject,30),topic:text(x.topic,LIMITS.title),motive:text(x.motive,LIMITS.inquiryMotive),did:text(x.did,LIMITS.inquiryDid),result:text(x.result,LIMITS.inquiryResult),revised:text(x.revised,LIMITS.inquiryRevised),output:(OUTPUTS as readonly string[]).includes(String(x.output))?String(x.output):'',next:text(x.next,LIMITS.inquiryNext)}),q=>!!(q.subject||q.topic||q.did||q.result)),
  activities:rows(r.activities,MAX_ROWS.activities,x=>({area:(AREAS as readonly string[]).includes(String(x.area))?String(x.area):AREAS[0],grade:int(x.grade,1,3,1),name:text(x.name,LIMITS.title),period:text(x.period,LIMITS.short),role:text(x.role,LIMITS.short),did:text(x.did,LIMITS.activityDid),learned:text(x.learned,LIMITS.activityLearned)}),a=>!!(a.name||a.did||a.learned)),
  books:rows(r.books,MAX_ROWS.books,x=>({title:text(x.title,LIMITS.title),subject:text(x.subject,30),note:text(x.note,LIMITS.bookNote)}),b=>!!b.title),
  community:{roles:text(community.roles,LIMITS.community),helping:text(community.helping,LIMITS.community)},
  reflection:{strengths:three(reflection.strengths),gaps:three(reflection.gaps),habits:text(reflection.habits,LIMITS.habits)},
  plan:{todo:text(plan.todo,LIMITS.plan),ask:text(plan.ask,LIMITS.plan)},
 }
}

/** 담임에게 보낼 파일의 내용. */
export function toSelfReportFile(report:SelfReport,now=new Date()):string{
 return JSON.stringify({...normalizeSelfReport(report),savedAt:now.toISOString()},null,1)
}
/** 파일을 읽는다. 이 양식의 파일이 아니거나 더 새로운 판이면 알기 쉬운 말로 알린다. */
export function parseSelfReportFile(content:string):SelfReport{
 let raw:unknown
 try{raw=JSON.parse(content)}catch{throw new SelfReportError('학교생활종합 보고서 파일이 아닙니다. 양식에서 ‘선생님께 보낼 파일 저장’으로 만든 파일을 골라 주세요.')}
 const r=raw as {format?:unknown;version?:unknown}|null
 if(!r||typeof r!=='object'||r.format!==SELF_REPORT_FORMAT)throw new SelfReportError('학교생활종합 보고서 파일이 아닙니다. 양식에서 ‘선생님께 보낼 파일 저장’으로 만든 파일을 골라 주세요.')
 if(typeof r.version!=='number'||r.version>SELF_REPORT_VERSION)throw new SelfReportError('더 새로운 양식으로 만든 파일입니다. 화면을 새로 고친 뒤 다시 불러와 주세요.')
 return normalizeSelfReport(raw)
}
/** 예: 학교생활종합보고서_2학년1반15번.drsr. 이름은 파일 이름에 넣지 않는다. */
export function selfReportFileName(report:SelfReport):string{
 const b=report.basic,who=[b.grade?`${b.grade}학년`:'',b.classNo?`${b.classNo}반`:'',b.number?`${b.number}번`:''].join('')
 return `학교생활종합보고서${who?'_'+who.replace(/[^0-9가-힣]/g,''):''}${SELF_REPORT_EXT}`
}

/** 영역마다 얼마나 채웠는지. 화면의 진행 표시와 저장 전 확인에 쓴다. */
export interface SectionProgress {id:string;title:string;done:boolean;hint:string}
export function selfReportProgress(report:SelfReport):SectionProgress[]{
 const r=normalizeSelfReport(report),b=r.basic
 const any=(...v:string[])=>v.some(s=>s.trim())
 return [
  {id:'basic',title:'기본 정보',done:!!(b.grade&&b.name&&b.major1),hint:'학년, 이름, 관심 진로를 적습니다.'},
  {id:'courses',title:'이수 과목',done:r.courses.length>=3,hint:'들은 과목을 학기별로 적습니다.'},
  {id:'inquiries',title:'과목별 탐구',done:r.inquiries.some(q=>q.subject&&q.did),hint:'과목에서 한 탐구를 한 건 이상 적습니다.'},
  {id:'activities',title:'창의적 체험활동',done:r.activities.length>=1,hint:'자율·동아리·진로·봉사 활동을 적습니다.'},
  {id:'books',title:'독서',done:r.books.length>=1,hint:'읽은 책이 있으면 적습니다.'},
  {id:'community',title:'학교생활과 공동체',done:any(r.community.roles,r.community.helping),hint:'맡은 일과 친구를 도운 일을 적습니다.'},
  {id:'reflection',title:'스스로 돌아보기',done:any(...r.reflection.strengths)&&any(...r.reflection.gaps),hint:'잘하는 것과 더 채우고 싶은 것을 적습니다.'},
  {id:'plan',title:'앞으로의 계획과 요청',done:any(r.plan.todo,r.plan.ask),hint:'남은 학기 계획과 선생님께 묻고 싶은 것을 적습니다.'},
 ]
}

const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!)
const para=(s:string)=>esc(s).replace(/\n/g,'<br>')
/** 학생이 쓴 내용을 A4로 인쇄하는 문서. 외부 자원을 부르지 않는다. */
export function selfReportPrintHtml(report:SelfReport):string{
 const r=normalizeSelfReport(report),b=r.basic
 const who=[b.grade?`${b.grade}학년`:'',b.classNo?`${b.classNo}반`:'',b.number?`${b.number}번`:'',b.name].filter(Boolean).join(' ')
 const field=(label:string,value:string)=>value?`<dt>${label}</dt><dd>${para(value)}</dd>`:''
 const table=(head:string[],body:string[][])=>body.length?`<table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body.map(row=>`<tr>${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`:'<p class="none">적은 내용이 없습니다.</p>'
 const term=(g:number,s:number)=>`${g}학년 ${s}학기`
 const sections:[string,string][]=[
  ['기본 정보',`<dl>${field('관심 진로·전공',[b.major1,b.major2].filter(Boolean).join(', '))}${field('관심을 갖게 된 계기',b.motive)}</dl>`],
  ['이수 과목',table(['학기','교과','과목','학점','힘을 쏟은 과목'],r.courses.map(c=>[term(c.grade,c.semester),esc(c.area),esc(c.subject),esc(c.credits),c.focus?'●':'']))+`<dl>${field('앞으로 들을 과목',r.coursePlan)}${field('듣지 못한 과목과 이유',r.courseMissed)}</dl>`],
  ['과목별 탐구',r.inquiries.length?r.inquiries.map(q=>`<article><h3>${term(q.grade,q.semester)} · ${esc(q.subject)}${q.topic?' — '+esc(q.topic):''}</h3><dl>${field('시작한 계기와 질문',q.motive)}${field('한 일',q.did)}${field('결과와 알게 된 것',q.result)}${field('예상과 달랐던 점, 고친 점',q.revised)}${field('남긴 결과물',q.output)}${field('다음에 이어 가고 싶은 것',q.next)}</dl></article>`).join(''):'<p class="none">적은 내용이 없습니다.</p>'],
  ['창의적 체험활동',r.activities.length?r.activities.map(a=>`<article><h3>${a.grade}학년 · ${esc(a.area)}${a.name?' — '+esc(a.name):''}</h3><dl>${field('기간·시간',a.period)}${field('맡은 역할',a.role)}${field('한 일',a.did)}${field('배운 점, 달라진 점',a.learned)}</dl></article>`).join(''):'<p class="none">적은 내용이 없습니다.</p>'],
  ['독서',table(['책 이름(지은이)','관련 과목','읽게 된 까닭과 남은 생각'],r.books.map(k=>[esc(k.title),esc(k.subject),para(k.note)]))],
  ['학교생활과 공동체',`<dl>${field('맡은 일과 실제로 한 일',r.community.roles)}${field('친구를 돕거나 의견을 조정한 일',r.community.helping)}</dl>`],
  ['스스로 돌아보기',`<dl>${field('내가 잘하는 것',r.reflection.strengths.filter(Boolean).map((s,i)=>`${i+1}. ${s}`).join('\n'))}${field('더 채우고 싶은 것',r.reflection.gaps.filter(Boolean).map((s,i)=>`${i+1}. ${s}`).join('\n'))}${field('공부 습관과 어려운 과목',r.reflection.habits)}</dl>`],
  ['앞으로의 계획과 요청',`<dl>${field('남은 학기에 하고 싶은 일',r.plan.todo)}${field('선생님께 묻고 싶은 것, 필요한 도움',r.plan.ask)}</dl>`],
 ]
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>학교생활종합 보고서${who?' · '+esc(who):''}</title><style>
@page{size:A4 portrait;margin:15mm}
body{margin:0 auto;padding:15mm;max-width:210mm;font-family:'Pretendard','Malgun Gothic','Apple SD Gothic Neo',sans-serif;font-size:10.5pt;line-height:1.65;color:#0f172a;word-break:keep-all;overflow-wrap:anywhere}
h1{font-size:18pt;margin:0 0 4pt;color:#12305f}.who{margin:0 0 10pt;padding-bottom:8pt;border-bottom:3px solid #12305f;color:#334155}
h2{font-size:12.5pt;margin:14pt 0 6pt;padding:3pt 10pt;background:#12305f;color:#fff;break-after:avoid}
h3{font-size:10.5pt;margin:8pt 0 3pt;break-after:avoid}article{break-inside:avoid;padding-bottom:5pt;border-bottom:1px solid #cbd5e1}
dl{margin:0}dt{font-weight:700;color:#12305f;margin-top:4pt;break-after:avoid}dd{margin:0}
table{width:100%;border-collapse:collapse;margin:4pt 0}th,td{border:1px solid #94a3b8;padding:3pt 6pt;text-align:left;vertical-align:top}th{background:#eef2f7}tr{break-inside:avoid}
.none{color:#64748b}@media print{body{padding:0;max-width:none}}
</style></head><body><h1>학교생활종합 보고서</h1><p class="who">${esc(who)||'학생 정보 없음'} · 학생이 직접 작성함</p>
${sections.map(([title,html],i)=>`<section><h2>${i+1}. ${title}</h2>${html}</section>`).join('')}</body></html>`
}
