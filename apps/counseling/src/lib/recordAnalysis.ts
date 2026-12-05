/*
 * 학생부 분석의 틀과 종합.
 *
 * 처리 경계
 * - AI에는 개인정보를 지운 학생부 글(조각)만 보낸다. 요청마다 원문 조각 하나와 고정된 지시문·응답 형식만 싣는다.
 * - 한 번 받은 분석 결과는 다음 AI 요청에 넣지 않는다. 부분 결과를 합치는 일(요소별 판정, 상담 우선순위)은 이 파일의 코드가 한다.
 * - '진학 정보'와 '전략 초안' 요청도 원문 전체와 고정된 지시문만 싣는다(admissionAdvice.ts, strategyDraft.ts).
 * - 점수·가중치·합격 가능성은 만들지 않는다. 기록이 없는 것을 약점으로 판단하지 않는다.
 */
import {callRelay,segmentRecord,OnlineRecordError,PAGE_MARK,SECTION_LABELS,type RelayOptions,type SectionKey} from './onlineRecord'
import {ADMISSION_SCHEMA,ADMISSION_SYSTEM,isAdmissionAdvice,normalizeAdvice,type AdmissionAdvice} from './admissionAdvice'
import {WRITING_STYLE} from './writingStyle'
import {STRATEGY_SCHEMA,STRATEGY_SYSTEM,isStrategyDraft,normalizeStrategyDraft,type StrategyDraft} from './strategyDraft'

export type Level='두드러짐'|'양호'|'보완 필요'|'근거 부족'
export const LEVELS:Level[]=['두드러짐','양호','보완 필요','근거 부족']
export type CompetencyId='academic'|'career'|'community'
export const COMPETENCIES:{id:CompetencyId;label:string;hint:string}[]=[
 {id:'academic',label:'학업역량',hint:'대학 교육을 이수하는 데 필요한 수학 능력'},
 {id:'career',label:'진로역량',hint:'자신의 진로와 전공(계열)에 관한 탐색 노력과 준비 정도'},
 {id:'community',label:'공동체역량',hint:'공동체의 일원으로서 갖춰야 할 바람직한 사고와 행동'},
]
/**
 * 평가 요소 10개. 여러 대학이 함께 쓰는 학생부종합전형 공통 평가요소(3역량 10항목)의 이름을 따른다.
 * look은 AI에게 주는 판단 관점, ask는 기록에서 근거를 찾지 못했을 때 교사가 학생에게 물어볼 기본 질문이다.
 */
export const ELEMENTS=[
 {id:'achievement',competency:'academic',label:'학업성취도',look:'교과 성적과 이수 과목의 수준, 학기에 따른 성취의 변화',ask:'성적이 오르거나 내린 과목이 있다면 그때 공부 방법이나 상황이 어떻게 달랐나요?'},
 {id:'attitude',competency:'academic',label:'학업태도',look:'스스로 배우려는 의지, 수업 참여, 어려운 내용을 붙잡고 해결한 과정',ask:'가장 어려웠던 수업 내용은 무엇이고, 그것을 어떻게 이해하게 되었나요?'},
 {id:'inquiry',competency:'academic',label:'탐구력',look:'질문을 만들고 자료를 찾아 비교·분석·검증하며 생각을 넓힌 과정',ask:'수업에서 생긴 질문을 끝까지 따라가 본 경험이 있나요? 무엇을 찾아보고 어떻게 확인했나요?'},
 {id:'course_effort',competency:'career',label:'전공(계열) 관련 교과 이수 노력',look:'희망 전공(계열)에 필요한 과목을 골라 이수한 정도와 선택의 이유',ask:'지금까지 고른 선택 과목은 어떤 이유로 골랐나요? 듣고 싶었지만 듣지 못한 과목이 있나요?'},
 {id:'course_achievement',competency:'career',label:'전공(계열) 관련 교과 성취도',look:'희망 전공(계열)과 관련된 과목의 성취 수준과 학습의 깊이',ask:'희망 전공과 가장 가까운 과목에서 스스로 가장 잘했다고 생각하는 활동은 무엇인가요?'},
 {id:'career_exploration',competency:'career',label:'진로 탐색 활동과 경험',look:'관심이 생긴 계기, 진로를 알아본 활동, 그 뒤 달라진 학습이나 선택',ask:'지금의 관심 분야는 언제, 무엇을 계기로 생겼나요? 그 뒤에 무엇을 더 알아보았나요?'},
 {id:'collaboration',competency:'community',label:'협업과 소통능력',look:'공동 과제에서 맡은 역할, 다른 의견을 듣고 조정한 과정',ask:'모둠 활동에서 의견이 갈렸을 때 어떻게 했나요? 본인이 맡은 일은 무엇이었나요?'},
 {id:'care',competency:'community',label:'나눔과 배려',look:'다른 사람의 필요를 알아차리고 도운 구체적인 행동',ask:'친구나 학급을 위해 꾸준히 한 일이 있나요? 왜 그 일을 하게 되었나요?'},
 {id:'integrity',competency:'community',label:'성실성과 규칙준수',look:'맡은 일을 끝까지 해내는 책임감, 출결과 기본 생활 태도',ask:'한 학기 동안 꾸준히 지킨 약속이나 맡은 역할이 있나요?'},
 {id:'leadership',competency:'community',label:'리더십',look:'공동의 목표를 위해 구성원을 이끌거나 일을 주도한 과정(직책 자체가 아니라 실제 행동)',ask:'여럿이 하는 일에서 먼저 제안하거나 이끈 경험이 있나요? 그때 어려웠던 점은 무엇이었나요?'},
] as const satisfies readonly {id:string;competency:CompetencyId;label:string;look:string;ask:string}[]
export type ElementId=typeof ELEMENTS[number]['id']
const ELEMENT_IDS=ELEMENTS.map(e=>e.id) as ElementId[]
export const elementOf=(id:ElementId)=>ELEMENTS.find(e=>e.id===id)!

/** 세특에서 드러난 배움의 행동. 과목별 표의 열이 된다. */
export const BEHAVIORS=['질문','자료 탐색','비교·분석','검증·실험','수정·보완','발표·공유','협업'] as const
export type Behavior=typeof BEHAVIORS[number]

export interface Quote {text:string;verified:boolean;page?:number;section?:string}
export interface ElementFinding {id:ElementId;level:Level;comments:{source:string;text:string}[];evidence:Quote[];questions:string[]}
export interface SubjectNote {subject:string;grade:number|null;topic:string;summary:string;behaviors:Behavior[];evidence:Quote[];thin:boolean}
export interface ActivityNote {area:string;grade:number|null;topic:string;role:string;summary:string;evidence:Quote[]}
export interface Course {subject:string;grade:number|null}
export interface GradeFlow {grade:number;focus:string;change:string}
export interface Thread {theme:string;steps:{grade:number|null;where:string;what:string}[]}
export interface Suggestion {title:string;how:string;element:ElementId|''}
export interface Priority {kind:'gap'|'check'|'thin'|'strength';title:string;why:string;question:string;element:ElementId|''}
export interface PartStatus {id:string;label:string;state:'done'|'failed';message:string;chars:number}
export interface RecordReport {
 version:2
 /** 분석한 자료. 없으면 학교생활기록부(record). self는 학생이 직접 쓴 학교생활종합 보고서다. */
 source?:'record'|'self'
 summary:string
 flows:GradeFlow[]
 threads:Thread[]
 competencies:Record<CompetencyId,Level>
 elements:ElementFinding[]
 subjects:SubjectNote[]
 activities:ActivityNote[]
 courses:Course[]
 suggestions:Suggestion[]
 priorities:Priority[]
 cautions:string[]
 parts:PartStatus[]
 /** 진학 정보. 이 단계가 생기기 전에 저장한 결과에는 없다. */
 admissions?:AdmissionAdvice
 /** 학생부만으로 쓴 전략 초안. 교사가 전략 수립 화면으로 가져가 고친다. */
 strategy?:StrategyDraft
}

// ───────── 원문 나누기 ─────────
export type PartKind='overview'|'subjects'|'creative'|'etc'|'whole'|'admissions'|'strategy'
export interface Part {id:string;kind:PartKind;label:string;text:string}
// 한 요청의 답이 중간에 끊기지 않도록 조각을 작게 잡는다. 긴 학생부는 요청 수가 늘어난다.
export const CHUNK_CHARS=24_000
const KIND_LABEL:Record<PartKind,string>={overview:'전체 흐름',subjects:'교과 세부능력·성적',creative:'창의적 체험활동',etc:'행동특성·출결·그 밖의 항목',whole:'학생부 전체',admissions:'진학 정보',strategy:'전략 초안'}
const kindOf=(key:SectionKey):Exclude<PartKind,'overview'|'whole'|'admissions'|'strategy'>=>key==='subjects'?'subjects':key==='creative'?'creative':'etc'

/** 긴 글을 쪽 경계에서 자른다. 한 쪽이 한도보다 길면 그 쪽은 그대로 한 조각이 된다. */
export function splitByPages(text:string,limit=CHUNK_CHARS):string[]{
 if(text.length<=limit)return [text]
 const blocks:string[]=[];let cur=''
 for(const line of text.match(/[^\n]*\n|[^\n]+$/g)||[]){
  if(PAGE_MARK.test(line.trim())&&cur.trim()){blocks.push(cur);cur=''}
  cur+=line
 }
 if(cur.trim())blocks.push(cur)
 const out:string[]=[];let buf=''
 for(const block of blocks){
  if(buf&&buf.length+block.length>limit){out.push(buf);buf=''}
  buf+=block
 }
 if(buf)out.push(buf)
 return out
}

/** 보낼 글을 '전체 흐름' 한 번, 항목 묶음 여러 번, '진학 정보' 한 번으로 나눈다. 항목 제목을 찾지 못하면 전체를 한 묶음으로 본다. */
export function planParts(text:string):Part[]{
 const parts:Part[]=[{id:'overview',kind:'overview',label:KIND_LABEL.overview,text}]
 const segments=segmentRecord(text)
 // 글 첫머리의 안내 줄(학생이 직접 쓴 글, 그림에서 읽은 글)은 나누어 보내는 모든 부분에 붙인다. 부분만 읽어도 자료의 성격을 알 수 있어야 한다.
 const note=/^(?:\[(?:이 글은|그림에서)[^\n]*\]\n)+/.exec(text)?.[0]||''
 const recognized=segments.some(s=>s.key!=='other')
 const groups=new Map<PartKind,string>()
 if(recognized)for(const s of segments){const kind=kindOf(s.key);groups.set(kind,(groups.get(kind)||'')+s.text)}
 else groups.set('whole',text)
 for(const kind of ['subjects','creative','etc','whole'] as PartKind[]){
  const body=groups.get(kind);if(!body||body.replace(/\[[^\]]*\]|\s/g,'').length<30)continue
  const pieces=splitByPages(body)
  pieces.forEach((piece,i)=>parts.push({id:pieces.length>1?`${kind}-${i+1}`:kind,kind,label:KIND_LABEL[kind]+(pieces.length>1?` (${i+1}/${pieces.length})`:''),text:note&&!piece.startsWith(note)?note+piece:piece}))
 }
 // 진학 정보는 학생부 전체를 읽고 대학·전형 목록과 견준다.
 parts.push({id:'admissions',kind:'admissions',label:KIND_LABEL.admissions,text})
 // 전략 초안도 학생부 전체만 읽고 쓴다. 학생의 다른 자료가 없어도 전략 수립을 시작할 수 있게 한다.
 parts.push({id:'strategy',kind:'strategy',label:KIND_LABEL.strategy,text})
 return parts
}

// ───────── 인용 확인과 위치 ─────────
const norm=(s:string)=>s.replace(/[\s·ㆍ⋅.,'"“”‘’()[\]]/g,'')
export interface SourceIndex {all:string;pages:{page:number;section:string;text:string}[]}
/** 보낸 글에서 쪽·항목별 색인을 만든다. 인용이 원문에 있는지, 몇 쪽 어느 항목인지 코드로 확인한다. */
export function indexSource(text:string):SourceIndex{
 const pages:SourceIndex['pages']=[]
 for(const seg of segmentRecord(text)){
  let page=seg.startPage,buf=''
  const flush=()=>{if(buf.trim())pages.push({page,section:SECTION_LABELS[seg.key],text:norm(buf)});buf=''}
  for(const line of seg.text.split('\n')){const m=PAGE_MARK.exec(line.trim());if(m){flush();page=Number(m[1])}else buf+=line+'\n'}
  flush()
 }
 return {all:norm(text.replace(/\[\d+쪽\]/g,'')),pages}
}
export function checkQuotes(list:unknown,index:SourceIndex):Quote[]{
 if(!Array.isArray(list))return []
 const seen=new Set<string>()
 return list.filter((q):q is string=>typeof q==='string'&&q.trim().length>0).map(q=>q.trim()).filter(q=>!seen.has(q)&&!!seen.add(q)).slice(0,4).map(text=>{
  const n=norm(text)
  if(n.length<4)return {text,verified:false}
  const hit=index.pages.find(p=>p.text.includes(n))
  if(hit)return {text,verified:true,page:hit.page,section:hit.section}
  return {text,verified:index.all.includes(n)}
 })
}

// ───────── AI 요청 형식 ─────────
const quotes={type:'array',items:{type:'string'},description:'원문에서 글자 그대로 옮긴 인용. 한 개에 100자 이내. 원문에 없는 문장은 쓰지 않는다.'}
// 서버는 type을 문자열 하나로만 받는다(['integer','null'] 같은 배열은 400으로 거절).
const grade={type:'integer',description:'기록된 학년(1~3). 알 수 없으면 0'}
const obj=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties})
const list=(properties:Record<string,unknown>)=>({type:'array',items:obj(properties)})
export const CHUNK_SCHEMA=obj({
 elements:list({id:{type:'string',enum:ELEMENT_IDS},level:{type:'string',enum:LEVELS},comment:{type:'string',description:'2~3문장. 첫 문장은 학년·과목(활동)과 학생이 실제로 한 일, 이어지는 문장은 그것이 이 요소에서 뜻하는 바. 요소 이름을 되풀이하지 않는다'},evidence:quotes,question:{type:'string',description:'상담에서 학생에게 물을 질문 한 문장. 기록에 나온 구체적인 장면을 짚어 묻고, 예·아니오로 끝나지 않게 한다'}}),
 subjects:list({subject:{type:'string'},grade,topic:{type:'string',description:'이 과목에서 다룬 탐구·활동 주제. 없으면 빈 문자열'},summary:{type:'string',description:'세부능력 및 특기사항에 적힌 학생의 활동과 거기서 배운 점을 2문장으로. 수업 내용 소개가 아니라 학생이 한 일을 쓴다'},behaviors:{type:'array',items:{type:'string',enum:[...BEHAVIORS]}},evidence:quotes,thin:{type:'boolean',description:'수업 내용만 나열되어 학생의 구체적인 행동이 드러나지 않으면 true'}}),
 activities:list({area:{type:'string',description:'자율·자치활동, 동아리활동, 진로활동, 봉사활동, 행동특성 및 종합의견, 독서활동, 출결상황 등 원문의 항목 이름. 수상경력은 넣지 않는다'},grade,topic:{type:'string'},role:{type:'string',description:'학생이 맡은 역할. 드러나지 않으면 빈 문자열'},summary:{type:'string'},evidence:quotes}),
 courses:list({subject:{type:'string'},grade}),
 suggestions:list({title:{type:'string'},how:{type:'string',description:'남은 학기에 학교 안에서 할 수 있는 일 1~2문장. 어느 과목이나 활동에서 무엇을 해 볼지 적는다'},element:{type:'string',enum:[...ELEMENT_IDS,'']}}),
 cautions:{type:'array',items:{type:'string'}},
})
export const OVERVIEW_SCHEMA=obj({
 summary:{type:'string',description:'4~5문장. 이 학생이 무엇에 관심을 두고 어떻게 배워 왔는지를 학년 순서로 이어 쓴다. 마지막 문장은 상담에서 먼저 살필 점'},
 flows:list({grade:{type:'integer'},focus:{type:'string',description:'그 학년에 두드러진 관심 주제와 배움'},change:{type:'string',description:'앞 학년과 견주어 달라진 점. 1학년은 출발점'}}),
 threads:list({theme:{type:'string',description:'여러 과목·활동에 걸쳐 이어진 주제'},steps:list({grade,where:{type:'string',description:'과목이나 활동 이름'},what:{type:'string'}})}),
 cautions:{type:'array',items:{type:'string'}},
})

const RULES=`규칙:
- 원문에 적힌 사실만 근거로 씁니다. 원문에 없는 활동·성적·수상을 만들지 않습니다.
- evidence에는 원문 문장을 글자 그대로 옮깁니다. 바꾸어 쓰거나 줄이지 않습니다.
- 내용이 비었거나 읽히지 않은 항목을 학생의 약점으로 판단하지 않습니다.
- 점수, 등급 컷, 대학별 합격 가능성을 추정하지 않습니다.
- ○○○, [학교], [가림]처럼 가려진 정보를 추측하지 않습니다.

${WRITING_STYLE}`
export const CHUNK_SYSTEM=`당신은 고등학교 진학 담당 교사의 상담 준비를 돕는 학생부종합전형 분석가입니다.
교사가 준 학교생활기록부 글의 한 부분(개인정보는 미리 지움)을 읽고 평가 요소별 근거를 찾습니다.

평가 요소(id: 이름 - 살필 점)
${ELEMENTS.map(e=>`- ${e.id}: ${e.label} - ${e.look}`).join('\n')}

${RULES}
- elements에는 이 부분에서 근거를 찾은 요소만 넣습니다. level은 두드러짐(구체적인 행동과 과정이 여러 번 확인됨), 양호(확인되나 구체성이 보통), 보완 필요(기록에서 부족함이 직접 확인됨), 근거 부족(관련 기록은 있으나 판단하기 어려움) 가운데 고릅니다.
- subjects에는 세부능력 및 특기사항이 있는 과목을 빠짐없이 넣습니다. behaviors에는 원문에서 실제로 확인되는 행동만 고릅니다.
- activities에는 비교과 활동 기록을 항목·학년별로 넣습니다. 수상경력은 넣지 않습니다.
- courses에는 성적표나 세특에 나온 이수 과목을 학년과 함께 넣습니다.
- suggestions에는 남은 학기에 할 수 있는 일을 0~3개 씁니다. cautions에는 교사가 원문과 대조해야 할 점을 씁니다.
- 해당하는 내용이 없는 배열은 빈 배열로 둡니다.`
export const OVERVIEW_SYSTEM=`당신은 고등학교 진학 담당 교사의 상담 준비를 돕는 학생부종합전형 분석가입니다.
교사가 준 학교생활기록부 글 전체(개인정보는 미리 지움)를 읽고 학년에 따른 배움의 흐름을 정리합니다.

${RULES}
- flows에는 기록이 있는 학년만 넣습니다.
- threads에는 둘 이상의 과목·활동이나 학년에 걸쳐 이어진 주제만 넣습니다(0~4개). 연결 근거가 없으면 억지로 묶지 않습니다.`

export interface AnalysisContext {grade?:number;targetMajor?:string}
export function buildPrompt(part:Part,context:AnalysisContext={}):string{
 const head=[context.grade?`현재 학년: 고등학교 ${context.grade}학년`:'',context.targetMajor?`관심 전공(교사 입력): ${context.targetMajor}`:''].filter(Boolean).join('\n')
 const scope=part.kind==='overview'||part.kind==='whole'||part.kind==='admissions'||part.kind==='strategy'?'학교생활기록부 글 전체':`학교생활기록부 가운데 '${part.label}' 부분`
 return `${head?head+'\n\n':''}다음은 개인정보를 지운 ${scope}입니다. 규칙에 따라 분석해 JSON으로만 답하세요.\n\n<학생부>\n${part.text}\n</학생부>`
}

// ───────── 응답 정리 ─────────
type Raw=Record<string,unknown>
const str=(v:unknown)=>typeof v==='string'?v.trim():''
const rows=(v:unknown)=>Array.isArray(v)?v.filter(x=>x&&typeof x==='object') as Raw[]:[]
const gradeOf=(v:unknown)=>typeof v==='number'&&v>=1&&v<=3?Math.round(v):null
const strings=(v:unknown)=>(Array.isArray(v)?v:[]).map(str).filter(Boolean)
/** 수상경력은 보고서에 넣지 않는다. AI가 넣어 보낸 행과 예전에 저장한 결과의 행을 함께 거른다. */
export const isAwardArea=(area:string)=>/수\s*상/.test(area)
export interface ChunkOut {elements:{id:ElementId;level:Level;comment:string;evidence:Quote[];question:string}[];subjects:SubjectNote[];activities:ActivityNote[];courses:Course[];suggestions:Suggestion[];cautions:string[]}
export interface OverviewOut {summary:string;flows:GradeFlow[];threads:Thread[];cautions:string[]}
export function normalizeChunk(raw:unknown,index:SourceIndex):ChunkOut{
 const r=(raw&&typeof raw==='object'?raw:{}) as Raw
 return {
  elements:rows(r.elements).filter(x=>ELEMENT_IDS.includes(x.id as ElementId)).map(x=>({id:x.id as ElementId,level:LEVELS.includes(x.level as Level)?x.level as Level:'근거 부족',comment:str(x.comment),evidence:checkQuotes(x.evidence,index),question:str(x.question)})),
  subjects:rows(r.subjects).map(x=>({subject:str(x.subject),grade:gradeOf(x.grade),topic:str(x.topic),summary:str(x.summary),behaviors:strings(x.behaviors).filter((b):b is Behavior=>(BEHAVIORS as readonly string[]).includes(b)),evidence:checkQuotes(x.evidence,index),thin:x.thin===true})).filter(x=>x.subject),
  activities:rows(r.activities).map(x=>({area:str(x.area),grade:gradeOf(x.grade),topic:str(x.topic),role:str(x.role),summary:str(x.summary),evidence:checkQuotes(x.evidence,index)})).filter(x=>x.area&&x.summary&&!isAwardArea(x.area)),
  courses:rows(r.courses).map(x=>({subject:str(x.subject),grade:gradeOf(x.grade)})).filter(x=>x.subject),
  suggestions:rows(r.suggestions).map(x=>({title:str(x.title),how:str(x.how),element:ELEMENT_IDS.includes(x.element as ElementId)?x.element as ElementId:'' as const})).filter(x=>x.title),
  cautions:strings(r.cautions),
 }
}
export function normalizeOverview(raw:unknown):OverviewOut{
 const r=(raw&&typeof raw==='object'?raw:{}) as Raw
 return {
  summary:str(r.summary),
  flows:rows(r.flows).map(x=>({grade:gradeOf(x.grade)??0,focus:str(x.focus),change:str(x.change)})).filter(x=>x.grade&&x.focus).sort((a,b)=>a.grade-b.grade),
  threads:rows(r.threads).map(x=>({theme:str(x.theme),steps:rows(x.steps).map(s=>({grade:gradeOf(s.grade),where:str(s.where),what:str(s.what)})).filter(s=>s.where||s.what)})).filter(x=>x.theme&&x.steps.length>=2),
  cautions:strings(r.cautions),
 }
}

// ───────── 종합(코드) ─────────
const RANK:Record<Level,number|null>={'두드러짐':3,'양호':2,'보완 필요':1,'근거 부족':null}
/** 여러 판정을 하나로 합친다. 근거 부족은 평균에서 빼고, 모두 근거 부족이면 근거 부족이다. */
export function mergeLevels(levels:Level[]):Level{
 const ranks=levels.map(l=>RANK[l]).filter((r):r is number=>r!==null)
 if(!ranks.length)return '근거 부족'
 const avg=ranks.reduce((a,b)=>a+b,0)/ranks.length
 return avg>=2.5?'두드러짐':avg>=1.5?'양호':'보완 필요'
}
const uniqueBy=<T>(items:T[],key:(item:T)=>string)=>{const seen=new Set<string>();return items.filter(i=>{const k=key(i);if(seen.has(k))return false;seen.add(k);return true})}
const verifiedFirst=(q:Quote[])=>[...q].sort((a,b)=>Number(b.verified)-Number(a.verified))
const sortByGrade=<T extends {grade:number|null}>(items:T[])=>[...items].sort((a,b)=>(a.grade??9)-(b.grade??9))

export interface PartOutput {part:Pick<Part,'id'|'kind'|'label'>;chars:number;overview?:OverviewOut;chunk?:ChunkOut;admissions?:AdmissionAdvice;strategy?:StrategyDraft;error?:string}

/** 부분 결과를 한 보고서로 합친다. AI를 부르지 않는다. */
export function synthesize(outputs:PartOutput[]):RecordReport{
 const chunks=outputs.filter(o=>o.chunk)
 const overview=outputs.find(o=>o.overview)?.overview
 const elements:ElementFinding[]=ELEMENTS.map(def=>{
  const found=chunks.flatMap(o=>o.chunk!.elements.filter(e=>e.id===def.id).map(e=>({...e,source:o.part.label})))
  return {
   id:def.id,level:mergeLevels(found.map(f=>f.level)),
   comments:uniqueBy(found.filter(f=>f.comment).map(f=>({source:f.source,text:f.comment})),c=>c.text),
   evidence:verifiedFirst(uniqueBy(found.flatMap(f=>f.evidence),q=>q.text)).slice(0,6),
   questions:uniqueBy(found.map(f=>f.question).filter(Boolean),q=>q).slice(0,3),
  }
 })
 const competencies=Object.fromEntries(COMPETENCIES.map(c=>[c.id,mergeLevels(elements.filter(e=>elementOf(e.id).competency===c.id).map(e=>e.level))])) as Record<CompetencyId,Level>
 const subjects=sortByGrade(uniqueBy(chunks.flatMap(o=>o.chunk!.subjects),s=>`${s.grade}|${s.subject}`))
 const activities=sortByGrade(uniqueBy(chunks.flatMap(o=>o.chunk!.activities),a=>`${a.grade}|${a.area}|${a.topic}|${a.summary}`))
 const courses=sortByGrade(uniqueBy([...chunks.flatMap(o=>o.chunk!.courses),...subjects.map(s=>({subject:s.subject,grade:s.grade}))],c=>`${c.grade}|${c.subject.replace(/\s/g,'')}`))
 const suggestions=uniqueBy(chunks.flatMap(o=>o.chunk!.suggestions),s=>s.title).slice(0,8)

 // 상담에서 먼저 다룰 것: 기록에서 부족함이 확인된 요소 → 근거를 찾지 못해 직접 확인할 요소 → 근거가 얇은 과목 → 이어 갈 강점
 const evidenceCount=(e:ElementFinding)=>e.evidence.filter(q=>q.verified).length
 const priorities:Priority[]=[]
 for(const e of elements.filter(e=>e.level==='보완 필요').sort((a,b)=>evidenceCount(b)-evidenceCount(a)))
  priorities.push({kind:'gap',title:elementOf(e.id).label,why:e.comments[0]?.text||'기록에서 보완할 점이 확인됩니다.',question:e.questions[0]||elementOf(e.id).ask,element:e.id})
 for(const e of elements.filter(e=>e.level==='근거 부족'))
  priorities.push({kind:'check',title:elementOf(e.id).label,why:'학생부에서 판단할 근거를 찾지 못했습니다. 약점으로 보지 않고 학생에게 직접 확인합니다.',question:e.questions[0]||elementOf(e.id).ask,element:e.id})
 const thin=subjects.filter(s=>s.thin)
 if(thin.length)priorities.push({kind:'thin',title:'학생의 행동이 드러나지 않은 과목',why:`${thin.slice(0,6).map(s=>`${s.grade?s.grade+'학년 ':''}${s.subject}`).join(', ')}의 기록은 수업 내용 위주입니다. 실제로 한 활동을 확인합니다.`,question:'이 과목들에서 직접 조사하거나 발표한 내용이 있다면 무엇이었나요?',element:''})
 for(const e of elements.filter(e=>e.level==='두드러짐').sort((a,b)=>evidenceCount(b)-evidenceCount(a)))
  priorities.push({kind:'strength',title:elementOf(e.id).label,why:e.comments[0]?.text||'기록에서 강점이 여러 번 확인됩니다.',question:e.questions[0]||'이 강점을 남은 학기에 어떤 과목이나 활동으로 이어 가고 싶나요?',element:e.id})

 const unverified=elements.filter(e=>e.evidence.length&&!e.evidence.some(q=>q.verified))
 const cautions=uniqueBy([
  ...unverified.map(e=>`${elementOf(e.id).label}의 인용문이 원문에서 그대로 확인되지 않았습니다. 판정을 쓰기 전에 원문을 확인합니다.`),
  ...outputs.filter(o=>o.error).map(o=>`'${o.part.label}' 부분은 분석하지 못했습니다. 이 부분의 내용은 결과에 들어 있지 않습니다.`),
  ...(overview?.cautions||[]),...chunks.flatMap(o=>o.chunk!.cautions),
 ],c=>c).slice(0,12)

 return {
  version:2,
  summary:overview?.summary||'',flows:overview?.flows||[],threads:overview?.threads||[],
  competencies,elements,subjects,activities,courses,suggestions,priorities:priorities.slice(0,5),cautions,
  parts:outputs.map(o=>({id:o.part.id,label:o.part.label,state:o.error?'failed' as const:'done' as const,message:o.error||'',chars:o.chars})),
  admissions:outputs.find(o=>o.admissions)?.admissions,
  strategy:outputs.find(o=>o.strategy)?.strategy,
 }
}

// ───────── 실행 ─────────
export interface RunOptions extends RelayOptions {
 /** 앞선 실행의 부분 결과. 실패한 부분만 다시 부를 때 넘긴다. 이 값은 AI 요청에 실리지 않는다. */
 previous?:PartOutput[]
 concurrency?:number
 onProgress?:(done:number,total:number,label:string)=>void
}
export interface RunResult {report:RecordReport;outputs:PartOutput[]}

/**
 * 보낼 글을 부분으로 나눠 분석하고 합친다.
 * 요청 하나에는 원문 조각 하나만 들어간다. 일부가 실패해도 나머지로 보고서를 만들고 실패한 부분을 표시한다.
 */
export async function runAnalysis(text:string,context:AnalysisContext={},options:RunOptions={}):Promise<RunResult>{
 const parts=planParts(text)
 const index=indexSource(text)
 const kept=new Map((options.previous||[]).filter(o=>!o.error).map(o=>[o.part.id,o]))
 const outputs:PartOutput[]=new Array(parts.length)
 let done=0,next=0,fatal:OnlineRecordError|null=null
 const relay:RelayOptions={signal:options.signal,auth:options.auth,fetchImpl:options.fetchImpl}
 const work=async()=>{
  while(next<parts.length&&!fatal){
   const i=next++,part=parts[i]!
   const base={part:{id:part.id,kind:part.kind,label:part.label},chars:part.text.length}
   const reused=kept.get(part.id)
   if(reused){outputs[i]=reused}
   else try{
    const overview=part.kind==='overview',advice=part.kind==='admissions',plan=part.kind==='strategy'
    const raw=await callRelay({prompt:buildPrompt(part,context),systemInstruction:plan?STRATEGY_SYSTEM:advice?ADMISSION_SYSTEM:overview?OVERVIEW_SYSTEM:CHUNK_SYSTEM,schema:plan?STRATEGY_SCHEMA:advice?ADMISSION_SCHEMA:overview?OVERVIEW_SCHEMA:CHUNK_SCHEMA,maxOutputTokens:overview||advice?6000:16000,label:'counseling-record-analysis'},relay)
    if(plan){
     const draft=normalizeStrategyDraft(raw)
     if(!draft)throw new OnlineRecordError('EMPTY_RESULT','전략 초안을 만들지 못했습니다. 다시 시도해 주세요.')
     outputs[i]={...base,strategy:draft}
    }else outputs[i]=advice?{...base,admissions:normalizeAdvice(raw)}:overview?{...base,overview:normalizeOverview(raw)}:{...base,chunk:normalizeChunk(raw,index)}
   }catch(e){
    const err=e instanceof OnlineRecordError?e:new OnlineRecordError('UNKNOWN','분석을 마치지 못했습니다. 다시 시도해 주세요.')
    // 로그인·권한·취소는 다른 부분도 같은 이유로 실패하므로 바로 멈춘다.
    if(['AUTH_REQUIRED','EDUCATOR_ONLY','NOT_APPROVED','CANCELLED','SERVER_BUDGET','SERVER_CONFIG','BYOK_REQUIRED'].includes(err.code))fatal=err
    outputs[i]={...base,error:err.message}
   }
   options.onProgress?.(++done,parts.length,part.label)
  }
 }
 await Promise.all(Array.from({length:Math.min(options.concurrency??2,parts.length)},work))
 if(fatal)throw fatal
 const filled=parts.map((part,i)=>outputs[i]??{part:{id:part.id,kind:part.kind,label:part.label},chars:part.text.length,error:'분석하지 못했습니다.'})
 if(!filled.some(o=>o.chunk)){
  const first=filled.find(o=>o.error)?.error
  throw new OnlineRecordError('EMPTY_RESULT',first||'AI가 분석 결과를 돌려주지 않았습니다. 다시 시도해 주세요.')
 }
 return {report:synthesize(filled),outputs:filled}
}

/** 저장된 파일이나 브라우저 보관함에서 읽은 값이 이 형식인지 확인한다. */
export function isRecordReport(value:unknown):value is RecordReport{
 const v=value as Partial<RecordReport>|null
 return !!v&&typeof v==='object'&&v.version===2&&typeof v.summary==='string'&&Array.isArray(v.elements)&&v.elements.length===ELEMENTS.length&&v.elements.every(e=>ELEMENT_IDS.includes(e?.id)&&LEVELS.includes(e?.level)&&Array.isArray(e?.evidence)&&Array.isArray(e?.comments)&&Array.isArray(e?.questions))&&['subjects','activities','courses','suggestions','priorities','cautions','parts','flows','threads'].every(k=>Array.isArray((v as Record<string,unknown>)[k]))&&!!v.competencies&&(v.admissions===undefined||isAdmissionAdvice(v.admissions))&&(v.strategy===undefined||isStrategyDraft(v.strategy))
}
