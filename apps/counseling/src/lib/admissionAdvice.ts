/*
 * 학생부 분석의 '진학 정보' 단계.
 *
 * 처리 경계
 * - 대상은 2028학년도 대학입학전형 시행계획을 대조한 17개 대학의 수시 학생부 위주 일반 전형이다(admission-brief.json).
 * - AI에는 다른 부분과 같이 개인정보를 지운 학생부 글만 보낸다. 대학·전형 목록은 고정된 지시문에 싣고, 앞 단계의 분석 결과는 보내지 않는다.
 * - AI는 대학·전형·분야를 고르고 이유를 쓴다. 전형 방법·수능최저·면접·지원자격은 AI의 글이 아니라 목록의 값을 그대로 보여 준다.
 * - 대학별 합격선 자료는 없다(2028학년도는 내신 5등급제 첫 해). 대신 학생부의 석차등급 평균과 대학 묶음별 잠정 기준(GRADE_LIMITS)을 견주어,
 *   성적 차이가 큰 대학은 추천에서 빼고 '참고'로만 보여 준다. 평균은 AI가 옮겨 적은 과목별 석차등급으로 코드가 계산한다.
 * - '현재'와 '보완'은 성적 수준이 기준 안에 든 곳 가운데 전형 요건과 기록의 맞음새로 나눈다.
 */
import brief from '../data/admission-brief.json'
import taxonomy from '../data/private-strategy-taxonomy.json'
import {WRITING_STYLE} from './writingStyle'

export interface BriefRoute {id:string;type:string;name:string;groups:string[];selection:string[];csat:string[];interview:string[];eligibility:string}
export interface BriefUniversity {id:string;name:string;reviewed_on:string;source_url:string;courses:string[];routes:BriefRoute[]}
export const ADMISSION_YEAR=brief.admission_year
export const ADMISSION_REVIEWED_ON=brief.reviewed_on
export const UNIVERSITIES=brief.universities as BriefUniversity[]
export const universityOf=(id:string)=>UNIVERSITIES.find(u=>u.id===id)
export const routeOf=(university:string,route:string)=>universityOf(university)?.routes.find(r=>r.id===route)
const DEPARTMENTS=taxonomy.departments as Record<string,{name:string;field?:string}>
export const FIELD_IDS=Object.keys(DEPARTMENTS)
export const fieldLabel=(id:string)=>DEPARTMENTS[id]?.name||''
/** 분야가 속한 큰 갈래(health, engineering …). 없으면 빈 문자열. */
export const fieldGroup=(id:string)=>DEPARTMENTS[id]?.field||''

/** far는 기록은 맞지만 성적 차이가 커서 지금은 권하지 않는 곳이다. 참고로만 보여 준다. */
export type Tier='now'|'effort'|'far'
export const TIER_LABEL:Record<Tier,string>={now:'현재 성적과 기록으로 지원을 검토할 수 있는 대학·학과',effort:'남은 학기에 성적과 기록을 보완하면 지원을 검토할 수 있는 대학·학과',far:'기록은 맞지만 성적 차이가 커서 지금은 권하지 않는 대학·학과(참고)'}
export interface AdmissionPick {university:string;route:string;field:string;unit:string;tier:Tier;fit:string;prepare:string;check:string}
/** 학생부에서 읽은 석차등급. average는 학점으로 가중한 평균(소수 둘째 자리), scale은 5등급제인지 9등급제인지. */
export interface GradeLevel {average:number;count:number;scale:5|9}
export interface AdmissionAdvice {interest:string;picks:AdmissionPick[];cautions:string[];grade?:GradeLevel|null}

/**
 * 대학 묶음과 성적 기준(잠정). 대학이 발표한 값이 아니다.
 * 2028학년도는 5등급제 첫 해라 합격선이 없어, 9등급제 때 학생부 위주 전형의 일반적인 합격 분포를 5등급제 누적 비율(1등급 10%, 2등급 34%, 3등급 66%)로 옮겨 어림한 값이다.
 * 실제 결과가 쌓이면 이 표만 고치면 된다. 값은 '석차등급 평균이 이 값 이하'라는 뜻이다.
 */
export type Band='가'|'나'|'다'
export const BAND_OF:Record<string,Band>={snu:'가',yu:'가',ku:'가',kaist:'가',postech:'가',skku:'나',sg:'나',hyu:'나',cau:'나',khu:'나',hufs:'나',gist:'나',dgist:'나',unist:'나',kentech:'나',dgu:'다',knu:'다'}
export const GRADE_LIMITS:Record<Band,{now:number;effort:number}>={가:{now:1.3,effort:1.6},나:{now:1.6,effort:2.0},다:{now:2.0,effort:2.5}}
export const bandOf=(university:string):Band=>BAND_OF[university]||'나'
/** 성적 수준으로 볼 때 그 대학을 어느 묶음까지 올릴 수 있는지. 성적을 읽지 못했거나 9등급제 기록이면 판단하지 않는다(null). */
export function gradeCeiling(university:string,grade?:GradeLevel|null):Tier|null{
 if(!grade||grade.scale!==5)return null
 const limit=GRADE_LIMITS[bandOf(university)]
 return grade.average<=limit.now?'now':grade.average<=limit.effort?'effort':'far'
}
export const MAX_PICKS=8

// ───────── AI 요청 ─────────
const cut=(s:string,n:number)=>s.length<=n?s:s.slice(0,n-1)+'…'
const line=(items:string[],n:number)=>cut(items.join(' / '),n)
/** AI에게 주는 대학·전형 목록. 고르는 데 필요한 만큼만 줄여 싣는다. */
export const CATALOG_TEXT=UNIVERSITIES.map(u=>[
 `■ ${u.id} | ${u.name} | 성적 묶음 ${bandOf(u.id)}${u.courses.length?` | 과목 안내: ${line(u.courses,320)}`:''}`,
 ...u.routes.map(r=>`  - ${r.id} | ${r.type} | ${r.name} | 모집단위: ${line(r.groups,140)} | 전형: ${line(r.selection,150)} | 수능최저: ${line(r.csat,190)}${r.interview.length?` | 면접: ${line(r.interview,70)}`:''} | 자격: ${cut(r.eligibility,110)}`),
].join('\n')).join('\n')

const TIER_WORD:Record<string,Tier>={'현재':'now','보완':'effort'}
const obj=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties})
export const ADMISSION_SCHEMA=obj({
 grades:{type:'array',description:'교과학습발달상황의 성적 표에서 석차등급이 숫자로 적힌 과목을 학기마다 한 줄씩 그대로 옮긴다. 석차등급이 없거나 읽히지 않는 과목은 넣지 않는다',items:obj({subject:{type:'string'},credits:{type:'integer',description:'학점(단위 수)'},rank:{type:'integer',description:'석차등급'}})},
 interest:{type:'string',description:'학생부에서 읽히는 관심 분야와 그렇게 본 근거 1~2문장'},
 picks:{type:'array',items:obj({
  university:{type:'string',enum:UNIVERSITIES.map(u=>u.id)},
  route:{type:'string',description:'그 대학의 전형 id. 목록에 적힌 값만 쓴다'},
  field:{type:'string',enum:FIELD_IDS},
  unit:{type:'string',description:'목록의 모집단위 칸에 이름이 적혀 있는 모집단위일 때만 그 이름. 아니면 빈 문자열'},
  tier:{type:'string',enum:Object.keys(TIER_WORD)},
  fit:{type:'string',description:'이 학생의 기록 가운데 이 분야·전형과 맞는 점 1~2문장. 과목명이나 탐구 주제를 들어 쓴다'},
  prepare:{type:'string',description:'남은 학기에 이어 가거나 보완할 일 1~2문장'},
  check:{type:'string',description:'지원 전에 확인할 요건 한 문장(수능최저, 과목 안내, 면접, 지원자격 가운데 해당하는 것)'},
 })},
 cautions:{type:'array',items:{type:'string'}},
})
export const ADMISSION_SYSTEM=`당신은 고등학교 진학 담당 교사의 상담 준비를 돕습니다.
교사가 준 학교생활기록부 글 전체(개인정보는 미리 지움)를 아래 ${ADMISSION_YEAR}학년도 대학·전형 목록과 견주어, 상담에서 함께 살펴볼 대학·전형·분야를 고릅니다.

분야(field) 값
${FIELD_IDS.map(id=>`- ${id}: ${fieldLabel(id)}`).join('\n')}

규칙:
- 목록에 있는 대학과 전형만 고릅니다. 목록에 없는 사실(모집인원, 경쟁률, 합격선, 등급 컷)을 쓰지 않습니다.
- 대학별 합격선 자료는 없습니다. 합격 가능성이나 안정·적정·상향을 말하지 않습니다. 다만 성적 수준이 크게 모자란 대학을 권하지 않도록 아래 성적 기준을 지킵니다.
- 성적 기준: 성적 표의 석차등급을 학점으로 가중해 평균을 어림합니다(5등급제). 목록의 '성적 묶음'에 따라 평균이 다음 값 이하일 때만 고릅니다.
${(Object.keys(GRADE_LIMITS) as Band[]).map(b=>`  · 묶음 ${b}: 현재 ${GRADE_LIMITS[b].now} 이하, 보완 ${GRADE_LIMITS[b].effort} 이하`).join('\n')}
  평균이 '보완' 값보다 큰 묶음의 대학은 고르지 않습니다. 고를 수 있는 대학이 없으면 picks를 비우고, cautions에 이 목록 밖의 대학에서 찾아야 한다고 적습니다.
- 성적이 기준에 가까스로 드는 곳은 보완으로 두고, prepare에 어느 과목의 성적을 올려야 하는지 적습니다.
- 성적 기준 안에 든 곳을 전형 요건과 기록의 맞음새로 현재와 보완으로 나눕니다.
  · 현재: 관심 분야와 맞는 과목 이수와 탐구 기록이 이미 확인되고, 목록의 과목 안내·지원자격에 걸리는 점이 보이지 않습니다.
  · 보완: 분야와 맞는 기록이 얇거나, 과목 안내의 과목을 아직 이수하지 않았거나, 면접·수능최저 준비처럼 남은 학기에 채울 일이 뚜렷합니다.
- 관심 분야는 교사가 입력한 관심 전공을 먼저 따르고, 없으면 학생부의 이수 과목·탐구 주제·진로활동에서 읽습니다. 관심 분야가 드러나지 않으면 field를 undecided로 하고 picks를 줄입니다.
- 그 대학에 개설되지 않은 분야는 고르지 않습니다. 과학기술원처럼 무학과로 뽑는 대학은 unit을 비우고 field만 씁니다.
- 학교장 추천이 필요한 전형은 check에 그 사실을 적습니다. 자격 칸의 조건을 학생이 충족한다고 단정하지 않습니다.
- picks는 성적 기준에 드는 곳 가운데 ${MAX_PICKS}개까지, 한 대학은 2개까지 고릅니다. 현재와 보완을 모두 살피되, 해당하는 것이 없으면 억지로 채우지 않습니다.
- 3학년처럼 남은 학기가 적으면 prepare에 지금 할 수 있는 일(면접 준비, 기록 확인 등)을 씁니다.
- fit에는 원문에 적힌 과목·활동만 근거로 씁니다. 원문에 없는 활동·성적을 만들지 않고, ○○○, [학교], [가림]처럼 가려진 정보를 추측하지 않습니다.
- cautions에는 교사가 대학 모집요강에서 직접 확인해야 할 점을 0~3개 씁니다.
- fit·prepare·check는 대학마다 같은 문장을 되풀이하지 않고, 그 대학·전형에 해당하는 내용으로 씁니다.

${WRITING_STYLE}

대학·전형 목록(■ 대학 id | 대학 이름 | 성적 묶음 | 과목 안내, 그 아래 줄은 - 전형 id | 유형 | 전형 이름 | 모집단위 | 전형 | 수능최저 | 면접 | 자격)
${CATALOG_TEXT}`

// ───────── 응답 정리 ─────────
const str=(v:unknown)=>typeof v==='string'?v.trim():''
/** AI가 옮겨 적은 과목별 석차등급으로 학점 가중 평균을 낸다. 5과목 미만이면 판단하지 않는다. */
export function gradeLevel(rows:unknown):GradeLevel|null{
 let sum=0,weight=0,count=0,max=0
 for(const x of (Array.isArray(rows)?rows:[]) as Record<string,unknown>[]){
  const rank=Number(x?.rank),credits=Number(x?.credits)
  if(!Number.isInteger(rank)||rank<1||rank>9)continue
  const w=Number.isFinite(credits)&&credits>0&&credits<=10?credits:1
  sum+=rank*w;weight+=w;count++;max=Math.max(max,rank)
 }
 return count>=5?{average:Math.round(sum/weight*100)/100,count,scale:max>5?9:5}:null
}
/**
 * 목록에 없는 대학·전형·분야를 고른 항목은 버린다. 한 대학은 2개까지, 모두 MAX_PICKS개까지 둔다.
 * 성적 수준이 기준에 못 미치는 곳은 AI가 어떻게 답했든 '보완'이나 '참고'로 내린다.
 */
export function normalizeAdvice(raw:unknown):AdmissionAdvice{
 const r=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>
 const seen=new Set<string>(),perUniversity=new Map<string,number>()
 const picks:AdmissionPick[]=[]
 for(const x of (Array.isArray(r.picks)?r.picks:[]) as Record<string,unknown>[]){
  if(!x||typeof x!=='object')continue
  const university=str(x.university),route=str(x.route),field=str(x.field),tier=TIER_WORD[str(x.tier)],fit=str(x.fit)
  const found=routeOf(university,route)
  if(!found||!FIELD_IDS.includes(field)||!tier||!fit)continue
  const key=`${university}|${route}|${field}`,count=perUniversity.get(university)||0
  if(seen.has(key)||count>=2)continue
  seen.add(key);perUniversity.set(university,count+1)
  // 모집단위 이름은 목록에 실제로 적힌 것만 남긴다.
  const unit=str(x.unit),listed=found.groups.join(' ').replace(/\s/g,'')
  picks.push({university,route,field,unit:unit&&listed.includes(unit.replace(/\s/g,''))?unit:'',tier,fit,prepare:str(x.prepare),check:str(x.check)})
 }
 const order:Tier[]=['now','effort','far'],grade=gradeLevel(r.grades)
 for(const p of picks){const top=gradeCeiling(p.university,grade);if(top&&order.indexOf(top)>order.indexOf(p.tier))p.tier=top}
 return {
  grade,
  interest:str(r.interest),
  picks:picks.slice(0,MAX_PICKS).sort((a,b)=>order.indexOf(a.tier)-order.indexOf(b.tier)),
  cautions:(Array.isArray(r.cautions)?r.cautions:[]).map(str).filter(Boolean).slice(0,3),
 }
}
/** 담임이 직접 넣은 성적이 있으면 그 평균을 쓴다. 성적이 모자란 곳은 더 내리고, 올리지는 않는다. */
export function withGrade(advice:AdmissionAdvice,grade:GradeLevel|null):AdmissionAdvice{
 const order:Tier[]=['now','effort','far']
 const picks=advice.picks.map(p=>{const top=gradeCeiling(p.university,grade);return top&&order.indexOf(top)>order.indexOf(p.tier)?{...p,tier:top}:p})
 return {...advice,grade,picks:picks.sort((a,b)=>order.indexOf(a.tier)-order.indexOf(b.tier))}
}
/** 저장된 값의 모양만 확인한다. 목록에서 사라진 전형은 보고서를 만들 때 걸러 낸다. */
export function isAdmissionAdvice(value:unknown):value is AdmissionAdvice{
 const v=value as Partial<AdmissionAdvice>|null
 return !!v&&typeof v==='object'&&typeof v.interest==='string'&&Array.isArray(v.cautions)&&Array.isArray(v.picks)&&v.picks.every(p=>!!p&&typeof p.university==='string'&&typeof p.route==='string'&&typeof p.field==='string'&&(p.tier==='now'||p.tier==='effort'||p.tier==='far')&&typeof p.fit==='string')&&(v.grade==null||(typeof v.grade.average==='number'&&typeof v.grade.count==='number'))
}
