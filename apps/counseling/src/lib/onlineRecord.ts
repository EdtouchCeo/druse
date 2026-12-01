/*
 * 온라인 학생부 PDF 분석 — 문서작성 AI·특기사항 AI와 같은 서버 AI(Claude)를 쓴다.
 * 1) PDF 글자는 브라우저에서 꺼낸다(파일 자체는 어디에도 올리지 않는다).
 * 2) 인적·학적사항 항목과 이름·학번·주민등록번호·연락처·주소를 지운 글만 보낸다.
 * 3) 결과는 이 화면에만 두고 온라인 기록에 저장하지 않는다.
 * Claude API 키는 EdTouch 서버에만 있다. 승인 교사인지는 서버가 교사 세션 토큰으로 다시 확인한다.
 */
import {SchoolSessionAuth} from './schoolSession'

export const RELAY_URL='https://service-63986215827.us-west1.run.app/api/llm/generate-open'
export const PDFJS_BASE='/counseling/vendor/pdfjs/'
export const MAX_BYTES=20*1024*1024
export const MAX_PAGES=80
export const MAX_CHARS=160000
const TIMEOUT_MS=300_000

export type Level='두드러짐'|'양호'|'보완 필요'|'근거 부족'
export interface Quote {text:string;verified?:boolean}
export interface Competency {level:Level;comment:string;evidence:Quote[]}
export interface RecordAnalysis {
 summary:string
 competencies:{academic:Competency;career:Competency;community:Competency}
 strengths:{title:string;detail:string;evidence:Quote[]}[]
 improvements:{title:string;detail:string;action:string}[]
 areas:{name:string;finding:string;evidence:Quote[]}[]
 suggestions:{title:string;how:string}[]
 questions:string[]
 cautions:string[]
}
export interface ExtractedRecord {pages:string[];pageCount:number;emptyPages:number[]}
export interface PreparedText {text:string;removed:{label:string;count:number}[];truncated:boolean;chars:number}

export class OnlineRecordError extends Error {
 constructor(public code:string,message:string){super(message);this.name='OnlineRecordError'}
}

type PdfJs={getDocument:(src:unknown)=>{promise:Promise<PdfDoc>};GlobalWorkerOptions:{workerSrc:string};version?:string}
type PdfDoc={numPages:number;getPage:(n:number)=>Promise<{getTextContent:()=>Promise<{items:{str?:string;hasEOL?:boolean;transform?:number[]}[]}>}>;destroy?:()=>Promise<void>}
let pdfjsPromise:Promise<PdfJs>|null=null

function loadPdfJs():Promise<PdfJs>{
 // 사이트에 있는 pdf.js(ES 모듈 빌드)를 그대로 쓴다. 번들에 넣지 않아 전략실 첫 화면이 무거워지지 않는다.
 return pdfjsPromise??=import(/* @vite-ignore */ PDFJS_BASE+'pdf.min.js').then((mod:Partial<PdfJs>)=>{
  const lib=(typeof mod?.getDocument==='function'?mod as PdfJs:(globalThis as {pdfjsLib?:PdfJs}).pdfjsLib)
  if(!lib?.getDocument)throw new Error('pdfjs')
  lib.GlobalWorkerOptions.workerSrc=PDFJS_BASE+'pdf.worker.min.js'
  return lib
 }).catch(()=>{pdfjsPromise=null;throw new OnlineRecordError('PDFJS','PDF 판독기를 불러오지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.')})
}

export async function checkPdfFile(file:File):Promise<void>{
 if(!file.size)throw new OnlineRecordError('EMPTY','빈 파일입니다. 학생부 PDF를 다시 선택해 주세요.')
 if(file.size>MAX_BYTES)throw new OnlineRecordError('TOO_LARGE','20MB 이하의 PDF만 분석할 수 있습니다.')
 const head=new Uint8Array(await file.slice(0,5).arrayBuffer())
 if(String.fromCharCode(...head)!=='%PDF-')throw new OnlineRecordError('NOT_PDF','PDF 파일이 아닙니다. 나이스에서 내려받은 학생부 PDF를 선택해 주세요.')
}

/** 줄 단위로 글자를 모은다. pdf.js 3.x의 hasEOL과 y좌표 변화를 함께 본다. */
export function joinTextItems(items:{str?:string;hasEOL?:boolean;transform?:number[]}[]):string{
 let out='',lastY:number|null=null
 for(const item of items){
  const str=item.str??''
  const y=item.transform?.[5]
  if(lastY!==null&&typeof y==='number'&&Math.abs(y-lastY)>2&&!out.endsWith('\n'))out+='\n'
  out+=str
  if(item.hasEOL)out+='\n'
  if(typeof y==='number')lastY=y
 }
 return out.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim()
}

export async function extractPdf(file:File,password='',onPage?:(done:number,total:number)=>void):Promise<ExtractedRecord>{
 await checkPdfFile(file)
 const lib=await loadPdfJs()
 const data=new Uint8Array(await file.arrayBuffer())
 let doc:PdfDoc
 try{doc=await lib.getDocument({data,password:password||undefined,cMapUrl:PDFJS_BASE+'cmaps/',cMapPacked:true,standardFontDataUrl:PDFJS_BASE+'standard_fonts/',isEvalSupported:false}).promise}
 catch(e){
  const name=(e as {name?:string})?.name
  if(name==='PasswordException')throw new OnlineRecordError('PASSWORD',password?'PDF 비밀번호가 맞지 않습니다.':'비밀번호가 걸린 PDF입니다. 비밀번호를 입력해 주세요.')
  throw new OnlineRecordError('BROKEN','PDF를 열지 못했습니다. 파일이 손상되지 않았는지 확인해 주세요.')
 }
 try{
  if(doc.numPages>MAX_PAGES)throw new OnlineRecordError('TOO_MANY_PAGES',`${MAX_PAGES}쪽 이하의 PDF만 분석할 수 있습니다. (현재 ${doc.numPages}쪽)`)
  const pages:string[]=[],emptyPages:number[]=[]
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n)
   const text=joinTextItems((await page.getTextContent()).items)
   pages.push(text)
   if(text.replace(/\s/g,'').length<20)emptyPages.push(n)
   onPage?.(n,doc.numPages)
  }
  if(emptyPages.length===pages.length)throw new OnlineRecordError('NO_TEXT','글자를 읽을 수 없는 PDF입니다(스캔 이미지). 나이스에서 내려받은 원본 PDF를 사용하거나 교사 PC 로컬 분석을 이용해 주세요.')
  return {pages,pageCount:doc.numPages,emptyPages}
 }finally{await doc.destroy?.().catch(()=>{})}
}

const escapeRe=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')

/**
 * 외부로 보내기 전에 개인을 알아볼 수 있는 정보를 지운다.
 * 인적·학적사항 항목은 통째로 빼고, 나머지에서 이름·학번·주민등록번호·전화·주소·보호자 이름을 가린다.
 */
export function prepareForAi(pages:string[],known:{name?:string;studentNumber?:string}={}):PreparedText{
 const counts=new Map<string,number>()
 const bump=(label:string,n=1)=>{if(n>0)counts.set(label,(counts.get(label)||0)+n)}
 let text=pages.map((p,i)=>`[${i+1}쪽]\n${p}`).join('\n\n')
 const replace=(label:string,re:RegExp,to:string)=>{const all=text.match(new RegExp(re.source,re.flags.includes('g')?re.flags:re.flags+'g'));bump(label,re.flags.includes('g')?all?.length||0:all?1:0);text=text.replace(re,to)}

 // 1. 인적·학적사항: 다음 대항목(2. 출결상황 등)이 나올 때까지 지운다.
 replace('인적·학적사항 항목',/(^|\n)\s*1\s*\.\s*인\s*적\s*[·ㆍ⋅.]?\s*학\s*적\s*사\s*항[\s\S]*?(?=\n\s*2\s*\.\s*출\s*결|\n\s*\[\d+쪽\]\n\s*2\s*\.|$)/,'$1[인적·학적사항 제외]')
 replace('주민등록번호',/\b\d{6}\s*-\s*[1-8][\d*]{6}\b/g,'[주민번호]')
 replace('전화번호',/\b0\d{1,2}\s*[-)]\s*\d{3,4}\s*-\s*\d{4}\b/g,'[전화]')
 replace('주소',/(주\s*소\s*[:：]?)[^\n]*/g,'$1 [주소]')
 replace('성명 칸',/(성\s*명\s*[:：]?\s*)[가-힣]{2,5}/g,'$1○○○')
 replace('보호자 이름',/((?:부|모|보호자|부모)\s*(?:성명)?\s*[:：]\s*)[가-힣]{2,5}/g,'$1○○○')
 const name=known.name?.trim()
 if(name&&name.length>=2)replace('학생 이름',new RegExp(name.split('').map(escapeRe).join('\\s*'),'g'),'○○○')
 const number=known.studentNumber?.trim()
 if(number&&/^\d{4,8}$/.test(number))replace('학번',new RegExp(`(?<!\\d)${number}(?!\\d)`,'g'),'[학번]')
 replace('반·번호',/(\d\s*학년\s*)?\d{1,2}\s*반\s*\d{1,2}\s*번/g,'[반·번호]')
 replace('전자우편',/[\w.+-]+@[\w-]+\.[\w.-]+/g,'[전자우편]')

 const truncated=text.length>MAX_CHARS
 if(truncated)text=text.slice(0,MAX_CHARS)+'\n[분량 제한으로 이후 생략]'
 return {text,removed:[...counts].map(([label,count])=>({label,count})),truncated,chars:text.length}
}

const quote={type:'array',items:{type:'string'},description:'원문에서 그대로 옮긴 짧은 인용(60자 이내). 원문에 없는 문장은 쓰지 않는다.'}
const competency={type:'object',properties:{level:{type:'string',enum:['두드러짐','양호','보완 필요','근거 부족']},comment:{type:'string'},evidence:quote},required:['level','comment','evidence'],additionalProperties:false}
export const ANALYSIS_SCHEMA={type:'object',additionalProperties:false,required:['summary','competencies','strengths','improvements','areas','suggestions','questions','cautions'],properties:{
 summary:{type:'string',description:'학생의 배움 흐름을 3~4문장으로 요약'},
 competencies:{type:'object',additionalProperties:false,required:['academic','career','community'],properties:{academic:competency,career:competency,community:competency}},
 strengths:{type:'array',items:{type:'object',additionalProperties:false,required:['title','detail','evidence'],properties:{title:{type:'string'},detail:{type:'string'},evidence:quote}}},
 improvements:{type:'array',items:{type:'object',additionalProperties:false,required:['title','detail','action'],properties:{title:{type:'string'},detail:{type:'string'},action:{type:'string'}}}},
 areas:{type:'array',items:{type:'object',additionalProperties:false,required:['name','finding','evidence'],properties:{name:{type:'string'},finding:{type:'string'},evidence:quote}}},
 suggestions:{type:'array',items:{type:'object',additionalProperties:false,required:['title','how'],properties:{title:{type:'string'},how:{type:'string'}}}},
 questions:{type:'array',items:{type:'string'}},
 cautions:{type:'array',items:{type:'string'}},
}}

export const SYSTEM_INSTRUCTION=`당신은 대구 대륜고등학교 진학 담당 교사를 돕는 학생부종합전형 분석가입니다.
교사가 붙여 넣은 학교생활기록부 글(개인정보는 미리 지움)을 읽고 학업역량·진로역량·공동체역량을 근거에 따라 분석합니다.
규칙:
- 원문에 적힌 사실만 근거로 씁니다. 원문에 없는 활동·성적·수상을 만들지 않습니다.
- evidence에는 원문 문장을 글자 그대로 60자 이내로 옮깁니다. 바꾸어 쓰거나 요약하지 않습니다.
- 내용이 비었거나 읽히지 않은 항목을 학생의 약점으로 판단하지 않습니다. 그럴 때는 level을 '근거 부족'으로 둡니다.
- 대학별 합격 가능성·등급 컷·점수를 추정하지 않습니다.
- 학생 이름·학번 등 가려진 정보를 추측하지 않습니다.
- 문장은 교사가 바로 읽을 수 있는 짧은 존댓말 평서문(~입니다, ~합니다)으로 씁니다. 조사를 빼고 명사만 늘어놓지 않습니다.
- areas는 교과 세부능력 및 특기사항, 자율·자치활동, 동아리활동, 진로활동, 행동특성 및 종합의견 등 원문에 있는 항목만 3~7개 씁니다.
- strengths 3~5개, improvements 2~4개(action에는 남은 학년에 할 수 있는 구체적인 방법), suggestions 3~5개(탐구·독서·수업 활동 제안), questions 4~6개(면접·상담 질문), cautions에는 교사가 원문과 대조해야 할 점을 씁니다.`

export function buildPrompt(text:string,context:{grade?:number;targetMajor?:string}={}):string{
 const head=[context.grade?`현재 학년: 고등학교 ${context.grade}학년`:'',context.targetMajor?`관심 전공(교사 입력): ${context.targetMajor}`:''].filter(Boolean).join('\n')
 return `${head?head+'\n\n':''}다음은 개인정보를 지운 학교생활기록부 글입니다. 규칙에 따라 분석해 JSON으로만 답하세요.\n\n<학생부>\n${text}\n</학생부>`
}

const norm=(s:string)=>s.replace(/[\s·ㆍ⋅.,'"“”‘’()[\]]/g,'')
function verify(list:unknown,source:string):Quote[]{
 if(!Array.isArray(list))return []
 return list.filter((q):q is string=>typeof q==='string'&&q.trim().length>0).slice(0,4).map(q=>({text:q.trim(),verified:norm(q).length>=4&&source.includes(norm(q))}))
}
const str=(v:unknown)=>typeof v==='string'?v.trim():''
const levels:Level[]=['두드러짐','양호','보완 필요','근거 부족']

/** AI 응답을 화면 형식으로 고치고 인용이 원문에 있는지 확인한다. */
export function normalizeAnalysis(raw:unknown,sourceText:string):RecordAnalysis{
 const r=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>
 const source=norm(sourceText)
 const comp=(v:unknown):Competency=>{const c=(v&&typeof v==='object'?v:{}) as Record<string,unknown>;const level=levels.includes(c.level as Level)?c.level as Level:'근거 부족';return {level,comment:str(c.comment),evidence:verify(c.evidence,source)}}
 const arr=(v:unknown)=>Array.isArray(v)?v.filter(x=>x&&typeof x==='object') as Record<string,unknown>[]:[]
 const c=(r.competencies&&typeof r.competencies==='object'?r.competencies:{}) as Record<string,unknown>
 const result:RecordAnalysis={
  summary:str(r.summary),
  competencies:{academic:comp(c.academic),career:comp(c.career),community:comp(c.community)},
  strengths:arr(r.strengths).map(x=>({title:str(x.title),detail:str(x.detail),evidence:verify(x.evidence,source)})).filter(x=>x.title),
  improvements:arr(r.improvements).map(x=>({title:str(x.title),detail:str(x.detail),action:str(x.action)})).filter(x=>x.title),
  areas:arr(r.areas).map(x=>({name:str(x.name),finding:str(x.finding),evidence:verify(x.evidence,source)})).filter(x=>x.name),
  suggestions:arr(r.suggestions).map(x=>({title:str(x.title),how:str(x.how)})).filter(x=>x.title),
  questions:(Array.isArray(r.questions)?r.questions:[]).map(str).filter(Boolean),
  cautions:(Array.isArray(r.cautions)?r.cautions:[]).map(str).filter(Boolean),
 }
 if(!result.summary&&!result.strengths.length)throw new OnlineRecordError('EMPTY_RESULT','AI가 분석 결과를 돌려주지 않았습니다. 다시 시도해 주세요.')
 return result
}

const ERRORS:Record<string,string>={
 AUTH_REQUIRED:'로그인이 만료되었습니다. 사용 설명서에서 다시 로그인한 뒤 시도해 주세요.',
 EDUCATOR_ONLY:'승인된 교사 계정만 서버 AI를 쓸 수 있습니다.',
 NOT_APPROVED:'승인된 교사 계정만 서버 AI를 쓸 수 있습니다.',
 SERVER_BUDGET:'지금은 서버 AI를 쓸 수 없습니다. 잠시 후 다시 시도하거나 교사 PC 로컬 분석을 이용해 주세요.',
 SERVER_CONFIG:'지금은 서버 AI를 쓸 수 없습니다. 잠시 후 다시 시도하거나 교사 PC 로컬 분석을 이용해 주세요.',
 BYOK_REQUIRED:'지금은 서버 AI를 쓸 수 없습니다. 잠시 후 다시 시도하거나 교사 PC 로컬 분석을 이용해 주세요.',
 AI_REFUSED:'AI가 이 요청에 답하지 않았습니다. 다시 시도해 주세요.',
}
function errorFor(status:number,code?:string,message?:string):OnlineRecordError{
 if(code&&ERRORS[code])return new OnlineRecordError(code,ERRORS[code])
 if(status===401)return new OnlineRecordError('AUTH_REQUIRED',ERRORS.AUTH_REQUIRED!)
 if(status===403)return new OnlineRecordError('NOT_APPROVED',ERRORS.NOT_APPROVED!)
 if(status===413||status===400)return new OnlineRecordError('BAD_REQUEST','학생부 분량이 너무 길거나 형식이 맞지 않습니다. 필요한 학년의 PDF만 골라 다시 시도해 주세요.')
 if(status===429)return new OnlineRecordError('QUOTA','이용자가 많아 잠시 이용이 어렵습니다. 1분쯤 뒤에 다시 시도해 주세요.')
 if(status>=500)return new OnlineRecordError('BUSY','AI 서버가 혼잡합니다. 30초쯤 뒤에 다시 시도해 주세요.')
 return new OnlineRecordError('UNKNOWN',message||'분석을 마치지 못했습니다. 다시 시도해 주세요.')
}

const unfence=(t:string)=>t.replace(/^```(?:json)?\s*\n?/i,'').replace(/\n?```\s*$/,'').trim()

export interface AnalyzeOptions {signal?:AbortSignal;auth?:Pick<SchoolSessionAuth,'token'>;fetchImpl?:typeof fetch}

export async function analyzeRecord(text:string,context:{grade?:number;targetMajor?:string},options:AnalyzeOptions={}):Promise<RecordAnalysis>{
 const auth=options.auth??new SchoolSessionAuth(localStorage)
 const doFetch=options.fetchImpl??((...a:Parameters<typeof fetch>)=>globalThis.fetch(...a))
 let token:string
 try{token=await auth.token()}catch{throw new OnlineRecordError('AUTH_REQUIRED',ERRORS.AUTH_REQUIRED!)}
 const body=JSON.stringify({prompt:buildPrompt(text,context),systemInstruction:SYSTEM_INSTRUCTION,schema:ANALYSIS_SCHEMA,maxOutputTokens:12000,temperature:0.2,label:'counseling-record-analysis'})
 const timeout=AbortSignal.timeout(TIMEOUT_MS)
 const signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout
 const post=(t:string)=>doFetch(RELAY_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t,'x-auth-site':'daeryun'},body,signal})
 let res:Response
 try{
  res=await post(token)
  if(res.status===401){const fresh=await auth.token(true,token).catch(()=>'');if(fresh)res=await post(fresh)}
 }catch(e){
  if(options.signal?.aborted)throw new OnlineRecordError('CANCELLED','분석을 취소했습니다.')
  if((e as {name?:string})?.name==='TimeoutError'||timeout.aborted)throw new OnlineRecordError('TIMEOUT','AI 응답이 너무 오래 걸려 중단했습니다. 다시 시도해 주세요.')
  throw new OnlineRecordError('NETWORK','AI 서버에 연결하지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.')
 }
 const data=await res.json().catch(()=>null) as {text?:string;code?:string;error?:string}|null
 if(!res.ok)throw errorFor(res.status,data?.code,data?.error)
 let parsed:unknown
 try{parsed=JSON.parse(unfence(String(data?.text||'')))}catch{throw new OnlineRecordError('BAD_RESPONSE','AI 응답을 읽지 못했습니다. 다시 시도해 주세요.')}
 return normalizeAnalysis(parsed,text)
}

export function analysisAsText(a:RecordAnalysis):{strengths:string;gaps:string}{
 return {
  strengths:a.strengths.map(s=>`- ${s.title}: ${s.detail}`).join('\n'),
  gaps:a.improvements.map(s=>`- ${s.title}: ${s.detail}${s.action?` (방법: ${s.action})`:''}`).join('\n'),
 }
}
