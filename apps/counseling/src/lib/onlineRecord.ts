/*
 * 온라인 학생부 PDF 분석의 입력 쪽 — PDF 읽기, 개인정보 가림, 서버 AI(Claude) 호출.
 * 1) PDF 글자는 브라우저에서 꺼낸다(파일 자체는 어디에도 올리지 않는다).
 *    글자 정보가 없는 쪽(인쇄해서 만든 PDF, 스캔본)은 이 브라우저 안에서 그림을 글자로 읽는다(pageOcr.ts).
 * 2) 인적·학적사항, 수상경력, 학교폭력 조치상황 항목은 통째로 빼고, 이름·학번·주민등록번호·연락처·주소·학교 이름을 지운 글만 보낸다.
 * 3) AI로 보내는 것은 이 글뿐이다. 분석 결과는 어떤 요청에도 다시 싣지 않는다(recordAnalysis.ts).
 * 4) 결과는 이 브라우저에만 둔다(recordStore.ts). 학교 서버·온라인 기록에 보내지 않는다.
 * Claude API 키는 EdTouch 서버에만 있다. 승인 교사인지는 서버가 교사 세션 토큰으로 다시 확인한다.
 */
import {SchoolSessionAuth} from './schoolSession'
import {OCR_SCALE,OcrLoadError,openPageReader,type PageReader} from './pageOcr'

export const RELAY_URL='https://service-63986215827.us-west1.run.app/api/llm/generate-open'
export const PDFJS_BASE='/counseling/vendor/pdfjs/'
export const MAX_BYTES=20*1024*1024
export const MAX_PAGES=80
export const MAX_CHARS=160000
const TIMEOUT_MS=300_000

/** ocrPages는 글자 정보가 없어 그림에서 글자를 읽은 쪽이다. */
export interface ExtractedRecord {pages:string[];pageCount:number;emptyPages:number[];ocrPages:number[]}
export interface PreparedText {text:string;removed:{label:string;count:number}[];truncated:boolean;chars:number}
/** aliases는 학생부에서 찾았거나 교사가 분석 직전에 적어 준 학생 이름이다. 전략실에 이름이 없거나 가려져 적혀 있어도 본문의 이름을 지우는 데 쓴다. */
export interface KnownIdentity {name?:string;studentNumber?:string;extra?:string[];aliases?:string[]}
export interface Leak {label:string;sample:string}

export class OnlineRecordError extends Error {
 constructor(public code:string,message:string){super(message);this.name='OnlineRecordError'}
}

type PdfJs={getDocument:(src:unknown)=>{promise:Promise<PdfDoc>};GlobalWorkerOptions:{workerSrc:string};version?:string}
type PdfPage={getTextContent:()=>Promise<{items:{str?:string;hasEOL?:boolean;transform?:number[]}[]}>;getOperatorList:()=>Promise<{fnArray:unknown[]}>;getViewport:(o:{scale:number})=>{width:number;height:number};render:(o:{canvasContext:CanvasRenderingContext2D;viewport:unknown})=>{promise:Promise<void>}}
type PdfDoc={numPages:number;getPage:(n:number)=>Promise<PdfPage>;destroy?:()=>Promise<void>}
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

const MIN_PAGE_CHARS=20
const filled=(text:string)=>text.replace(/\s/g,'').length>=MIN_PAGE_CHARS
/** 쪽을 흰 바탕의 그림으로 그린다. 그림은 이 함수 밖으로 나가지 않는다. */
async function renderPage(page:PdfPage):Promise<HTMLCanvasElement>{
 const viewport=page.getViewport({scale:OCR_SCALE}),canvas=document.createElement('canvas')
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 if(!ctx)throw new OcrLoadError()
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
 await page.render({canvasContext:ctx,viewport}).promise
 return canvas
}

/** onPage의 mode는 지금 하는 일이다. 'ocr'은 그림에서 글자를 읽는 중이라는 뜻이다. */
export async function extractPdf(file:File,password='',onPage?:(done:number,total:number,mode:'text'|'ocr')=>void):Promise<ExtractedRecord>{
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
 let reader:PageReader|null=null
 try{
  if(doc.numPages>MAX_PAGES)throw new OnlineRecordError('TOO_MANY_PAGES',`${MAX_PAGES}쪽 이하의 PDF만 분석할 수 있습니다. (현재 ${doc.numPages}쪽)`)
  const pages:string[]=[],blank:number[]=[]
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n)
   const text=joinTextItems((await page.getTextContent()).items)
   pages.push(text)
   // 글자는 없는데 그려진 것이 있는 쪽만 그림에서 읽는다. 아무것도 없는 빈 쪽은 그대로 둔다.
   if(!filled(text)&&(await page.getOperatorList()).fnArray.length>0)blank.push(n)
   onPage?.(n,doc.numPages,'text')
  }
  const ocrPages:number[]=[]
  if(blank.length){
   onPage?.(0,blank.length,'ocr')
   try{reader=await openPageReader()}
   catch{throw new OnlineRecordError('OCR','글자 인식 도구를 불러오지 못했습니다. 새로고침한 뒤 다시 시도해 주세요. 계속 안 되면 나이스의 저장 버튼으로 받은 PDF를 올려 주세요.')}
   for(const [i,n] of blank.entries()){
    const canvas=await renderPage(await doc.getPage(n))
    const text=await reader.read(canvas)
    canvas.width=canvas.height=0
    if(filled(text)){pages[n-1]=text;ocrPages.push(n)}
    onPage?.(i+1,blank.length,'ocr')
   }
  }
  const emptyPages=pages.flatMap((text,i)=>filled(text)?[]:[i+1])
  if(emptyPages.length===pages.length)throw new OnlineRecordError('NO_TEXT','이 PDF에서 글자를 읽지 못했습니다. 그림에서 글자를 읽는 것도 시도했지만 읽히지 않았습니다. 나이스의 저장 버튼으로 받은 PDF나 더 선명한 스캔본을 올려 주세요.')
  return {pages,pageCount:doc.numPages,emptyPages,ocrPages}
 }finally{await reader?.close();await doc.destroy?.().catch(()=>{})}
}

const escapeRe=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const spaced=(s:string)=>s.split('').map(escapeRe).join('\\s*')

/** 학생부 대항목. 번호는 입학 연도에 따라 달라지므로 이름으로 찾는다. */
export type SectionKey='identity'|'attendance'|'awards'|'cert'|'violence'|'creative'|'subjects'|'reading'|'behavior'|'other'
export const SECTION_LABELS:Record<SectionKey,string>={identity:'인적·학적사항',attendance:'출결상황',awards:'수상경력',cert:'자격증 및 인증',violence:'학교폭력 조치상황',creative:'창의적 체험활동상황',subjects:'교과학습발달상황',reading:'독서활동상황',behavior:'행동특성 및 종합의견',other:'기타'}
const HEADINGS:[SectionKey,RegExp][]=[
 ['identity',/인\s*적\s*[·ㆍ⋅.\-]?\s*학\s*적\s*사\s*항/],['attendance',/출\s*결\s*상\s*황/],['awards',/수\s*상\s*경\s*력/],['cert',/자\s*격\s*증/],
 ['violence',/학\s*교\s*폭\s*력/],['creative',/창\s*의\s*적\s*체\s*험\s*활\s*동/],['subjects',/교\s*과\s*학\s*습\s*발\s*달\s*상\s*황/],
 ['reading',/독\s*서\s*활\s*동/],['behavior',/행\s*동\s*특\s*성/],
]
export const PAGE_MARK=/^\[(\d+)쪽\]$/
export interface Segment {key:SectionKey;startPage:number;text:string}
function headingOf(line:string):SectionKey|null{
 const t=line.trim()
 if(t.length>40||!/^\d{1,2}\s*[.,]/.test(t))return null
 for(const [key,re] of HEADINGS)if(re.test(t))return key
 return null
}
/** `[N쪽]` 표시가 들어 있는 글을 대항목 단위로 나눈다. 쪽 표시는 조각 안에 그대로 둔다. */
export function segmentRecord(text:string):Segment[]{
 const out:Segment[]=[];let page=1,cur:Segment={key:'other',startPage:1,text:''}
 for(const line of text.split('\n')){
  const m=PAGE_MARK.exec(line.trim());if(m)page=Number(m[1])
  const key=headingOf(line)
  if(key){if(cur.text.trim())out.push(cur);cur={key,startPage:page,text:''}}
  cur.text+=line+'\n'
 }
 if(cur.text.trim())out.push(cur)
 return out
}

// 수상경력은 대입에 반영되지 않아 분석에서 뺀다.
const DROPPED:SectionKey[]=['identity','awards','violence']
const ID_PATTERNS:[string,RegExp][]=[
 ['주민등록번호',/\b\d{6}\s*-\s*[1-8][\d*]{6}\b/g],
 ['전화번호',/\b0\d{1,3}\s*[-)]\s*\d{3,4}\s*-\s*\d{4}\b/g],
 ['전자우편',/[\w.+-]+@[\w-]+\.[\w.-]+/g],
]
const nameRe=(name:string)=>new RegExp(spaced(name),'g')
const numberRe=(n:string)=>new RegExp(`(?<!\\d)${n}(?!\\d)`,'g')
const validName=(v?:string)=>{const n=v?.trim()||'';return n.length>=2?n:''}
const namesOf=(known:KnownIdentity)=>[...new Set([known.name,...(known.aliases||[])].map(validName).filter(Boolean))]
/** 한글로만 된 온전한 이름인지. '안00'처럼 가려 적은 이름은 본문의 이름을 지우는 데 쓸 수 없다. */
export const isFullName=(v?:string)=>/^[가-힣]{2,5}$/.test(v?.trim()||'')
/** 학생부의 성명 칸과 쪽 아래 '성명' 줄에서 학생 이름을 찾는다. 찾은 이름은 가리는 데만 쓰고 어디에도 보내거나 저장하지 않는다. */
export function detectNames(pages:string[]):string[]{
 const found=new Map<string,number>()
 for(const page of pages)for(const m of page.matchAll(/(?<![가-힣])성\s*명\s*[:：]?\s*([가-힣]{2,5})(?![가-힣])/g)){
  const before=page.slice(Math.max(0,m.index-12),m.index)
  if(/담\s*임\s*$|[부모]\s*$|보호자\s*$/.test(before))continue
  found.set(m[1]!,(found.get(m[1]!)||0)+1)
 }
 return [...found].sort((a,b)=>b[1]-a[1]).map(([name])=>name).slice(0,3)
}
const validNumber=(v?:string)=>{const n=v?.trim()||'';return /^\d{4,8}$/.test(n)?n:''}

/**
 * 외부로 보내기 전에 개인을 알아볼 수 있는 정보를 지운다.
 * 인적·학적사항, 수상경력, 학교폭력 조치상황 항목은 통째로 빼고, 나머지에서 이름·학번·주민등록번호·전화·주소·학교 이름 등을 가린다.
 * extra는 교사가 미리보기에서 직접 고른 낱말이다.
 */
/** 그림에서 읽은 글은 이름의 한 글자가 틀리게 읽혀도 가린다. 앞에 다른 한글이 붙지 않은 세 글자만 본다. */
const nearNameRe=(name:string)=>new RegExp(`(?<![가-힣])(?:${[0,1,2].map(i=>name.split('').map((c,j)=>i===j?'[가-힣]':escapeRe(c)).join('\\s*')).join('|')})`,'g')
export const OCR_NOTE='[그림에서 글자를 읽은 쪽이 있습니다. 깨진 글자와 표의 숫자·과목명은 틀리게 읽혔을 수 있습니다. 뜻이 통하지 않는 곳은 짐작해 채우지 말고 확인이 필요하다고 적습니다.]'
/** keepPreamble: 학생이 쓴 보고서처럼 첫머리에 학적 표가 없는 글은 첫 조각을 지우지 않는다. */
export function prepareForAi(pages:string[],known:KnownIdentity={},ocrPages:number[]=[],options:{keepPreamble?:boolean}={}):PreparedText{
 const counts=new Map<string,number>()
 const bump=(label:string,n=1)=>{if(n>0)counts.set(label,(counts.get(label)||0)+n)}
 const joined=pages.map((p,i)=>`[${i+1}쪽]\n${p}`).join('\n\n')
 // 1. 통째로 빼는 항목: 다음 대항목이 나올 때까지 지우고 쪽 표시만 남긴다.
 let text=segmentRecord(joined).map((seg,index)=>{
  // 첫 대항목 앞의 학적 표(학과·반·번호·담임 이름)는 통째로 뺀다. 인적사항 제목이 읽히지 않았을 때 그 내용이 딸려 오는 것도 막는다.
  if(!options.keepPreamble&&index===0&&seg.key==='other'&&/담\s*임/.test(seg.text)){
   bump('학적 표(반·번호·담임)')
   const marks=seg.text.split('\n').filter(l=>PAGE_MARK.test(l.trim()))
   return '[학적 표 제외]\n'+(marks.length?marks.join('\n')+'\n':'')
  }
  if(!DROPPED.includes(seg.key))return seg.text
  bump(SECTION_LABELS[seg.key]+' 항목')
  const marks=seg.text.split('\n').filter(l=>PAGE_MARK.test(l.trim()))
  return `[${SECTION_LABELS[seg.key]} 제외]\n`+(marks.length?marks.join('\n')+'\n':'')
 }).join('')
 const replace=(label:string,re:RegExp,to:string)=>{bump(label,text.match(re)?.length||0);text=text.replace(re,to)}
 // 2. 형식이 정해진 식별 정보
 // 쪽 아래에 되풀이되는 '반·번호·성명' 줄과 출력 정보 줄(출력 일시·출력한 사람)은 줄째로 지운다.
 replace('쪽 아래 학생 정보',/^[^\n]*번\s*호\s*\d{1,2}\s*성\s*명[^\n]*$/gm,'[쪽 아래 정보]')
 replace('출력 정보',/^[^\n]*\d{4}\s*\.\s*\d{1,2}\s*\.\s*\d{1,2}\.?\s+\d{1,2}\s*:\s*\d{2}\s*\/[^\n]*$/gm,'[출력 정보]')
 replace('주민등록번호',ID_PATTERNS[0]![1],'[주민번호]')
 replace('주민등록번호',/(주\s*민\s*등\s*록\s*번\s*호\s*[:：]?)[ \t]*[^\s\[][^\n]*/g,'$1 [주민번호]')
 replace('전화번호',ID_PATTERNS[1]![1],'[전화]')
 replace('전자우편',ID_PATTERNS[2]![1],'[전자우편]')
 replace('주소',/(주\s*소\s*[:：]?)[^\n]*/g,'$1 [주소]')
 replace('생년월일',/(생\s*년\s*월\s*일\s*[:：]?\s*)\d{4}\s*[.\-년]\s*\d{1,2}\s*[.\-월]\s*\d{1,2}\s*[.일]?/g,'$1[생년월일]')
 replace('발급·문서 번호',/(?:문서\s*확인\s*번호|발급\s*번호)[^\n]*/g,'[발급 정보]')
 replace('성명 칸',/(성\s*명\s*[:：]?\s*)[가-힣]{2,5}/g,'$1○○○')
 replace('보호자 이름',/((?:부|모|보호자|부모)\s*(?:성명)?\s*[:：]\s*)[가-힣]{2,5}/g,'$1○○○')
 replace('담임 이름',/(담\s*임\s*(?:성\s*명\s*[:：]?|[:：])\s*)[가-힣]{2,5}/g,'$1○○○')
 // 3. 학생 이름(전략실에 입력된 이름, 학생부에서 찾은 이름, 교사가 적어 준 이름)과 학번
 for(const name of namesOf(known)){
  replace('학생 이름',nameRe(name),'○○○')
  if(!isFullName(name)||name.length!==3)continue
  // 성을 뺀 이름만 부른 곳("길동이는", "길동 학생")
  replace('학생 이름',new RegExp(`(?<![가-힣])${escapeRe(name.slice(1))}(?=이[가는를의도]|[은는이가의을를도과와]?[\\s,.]|에게|학생|[군양](?![가-힣]))`,'g'),'○○')
  if(ocrPages.length)replace('학생 이름(비슷하게 읽힌 것)',nearNameRe(name),'○○○')
 }
 const number=validNumber(known.studentNumber)
 if(number)replace('학번',numberRe(number),'[학번]')
 replace('반·번호',/(\d\s*학년\s*)?\d{1,2}\s*반\s*\d{1,2}\s*번(?!째)/g,'[반·번호]')
 replace('학교 이름',/[가-힣A-Za-z]{2,12}(?:초등|중|고등)학교/g,'[학교]')
 // 4. 교사가 직접 고른 낱말
 for(const word of new Set((known.extra||[]).map(w=>w.trim()).filter(w=>w.length>=2)))replace('직접 가린 낱말',new RegExp(spaced(word),'g'),'[가림]')

 if(ocrPages.length)text=OCR_NOTE+'\n'+text
 const truncated=text.length>MAX_CHARS
 if(truncated)text=text.slice(0,MAX_CHARS)+'\n[분량 제한으로 이후 생략]'
 return {text,removed:[...counts].map(([label,count])=>({label,count})),truncated,chars:text.length}
}

/** 보낼 글에 식별 정보가 남았는지 마지막으로 확인한다. 하나라도 있으면 전송하지 않는다. */
export function findLeaks(text:string,known:KnownIdentity={}):Leak[]{
 const out:Leak[]=[]
 const add=(label:string,re:RegExp)=>{const m=text.match(re);if(m?.length)out.push({label,sample:m[0]!.slice(0,20)})}
 for(const name of namesOf(known))add('학생 이름',nameRe(name))
 const number=validNumber(known.studentNumber);if(number)add('학번',numberRe(number))
 for(const [label,re] of ID_PATTERNS)add(label,re)
 return out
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
 if(status===413||/너무 깁니다/.test(message||''))return new OnlineRecordError('TOO_LONG','학생부 분량이 너무 깁니다. 필요한 학년의 PDF만 골라 다시 시도해 주세요.')
 if(status===400)return new OnlineRecordError('BAD_REQUEST','AI 서버가 요청을 받지 않았습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.'+(message?` (서버 안내: ${message.slice(0,120)})`:''))
 if(status===429)return new OnlineRecordError('QUOTA','이용자가 많아 잠시 이용이 어렵습니다. 1분쯤 뒤에 다시 시도해 주세요.')
 if(status>=500)return new OnlineRecordError('BUSY','AI 서버가 혼잡합니다. 30초쯤 뒤에 다시 시도해 주세요.')
 return new OnlineRecordError('UNKNOWN',message||'분석을 마치지 못했습니다. 다시 시도해 주세요.')
}

const unfence=(t:string)=>t.replace(/^```(?:json)?\s*\n?/i,'').replace(/\n?```\s*$/,'').trim()

export interface RelayOptions {signal?:AbortSignal;auth?:Pick<SchoolSessionAuth,'token'>;fetchImpl?:typeof fetch}
export interface RelayRequest {prompt:string;systemInstruction:string;schema:unknown;maxOutputTokens:number;label:string}

/**
 * 서버 AI에 한 번 묻고 JSON 응답을 돌려준다.
 * 요청에 싣는 것은 RelayRequest의 다섯 값과 temperature뿐이다. 학생 식별 정보나 앞선 분석 결과를 넣는 자리가 없다.
 */
export async function callRelay(request:RelayRequest,options:RelayOptions={}):Promise<unknown>{
 const auth=options.auth??new SchoolSessionAuth(localStorage)
 const doFetch=options.fetchImpl??((...a:Parameters<typeof fetch>)=>globalThis.fetch(...a))
 let token:string
 try{token=await auth.token()}catch{throw new OnlineRecordError('AUTH_REQUIRED',ERRORS.AUTH_REQUIRED!)}
 const body=JSON.stringify({prompt:request.prompt,systemInstruction:request.systemInstruction,schema:request.schema,maxOutputTokens:request.maxOutputTokens,temperature:0.2,label:request.label})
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
 try{return JSON.parse(unfence(String(data?.text||'')))}catch{throw new OnlineRecordError('BAD_RESPONSE','AI 응답을 읽지 못했습니다. 다시 시도해 주세요.')}
}
