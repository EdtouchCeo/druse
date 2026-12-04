/*
 * 학생부 분석 결과의 브라우저 보관함.
 * - 결과는 이 브라우저의 IndexedDB에만 둔다. 학교 서버·온라인 기록·AI로 보내는 코드가 이 파일에 없다.
 * - 학생부 원문과 AI로 보낸 글은 보관하지 않는다. 분석 결과와 학생 표시 정보만 둔다.
 * - 같은 PC를 여러 교사가 쓰는 경우에 대비해 로그인한 교사별로 나눠 보여 준다.
 * - 다른 PC로 옮기거나 따로 보관하려면 파일(JSON)로 내려받고 다시 불러온다.
 */
import {isRecordReport,type RecordReport} from './recordAnalysis'

export const DB_NAME='daeryun-record-analysis'
const STORE='analyses'
export const FILE_FORMAT='daeryun-record-analysis'

export interface StoredAnalysis {
 id:string
 owner:string
 caseId:string
 studentNumber:string
 studentName:string
 grade:number
 targetMajor:string
 fileName:string
 createdAt:string
 report:RecordReport
}
export interface AnalysisFile {format:typeof FILE_FORMAT;version:1;exported_at:string;analysis:Omit<StoredAnalysis,'owner'>}

export class RecordStoreError extends Error {constructor(message:string){super(message);this.name='RecordStoreError'}}

/** 사용 설명서 로그인 세션의 교사 식별자. 보관함을 교사별로 나누는 데만 쓴다. */
export function currentOwner(storage:Pick<Storage,'getItem'>=localStorage):string{
 try{
  const s=JSON.parse(storage.getItem('dr_sess_v1')||'null')
  let sub=''
  try{sub=String(JSON.parse(atob(String(s?.token).split('.')[1]!.replace(/-/g,'+').replace(/_/g,'/'))).sub||'')}catch{/* 토큰 형식이 달라도 아래 값으로 구분한다 */}
  return sub||String(s?.user?.id||s?.user?.email||'')||'this-browser'
 }catch{return 'this-browser'}
}

function open(factory:IDBFactory):Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=factory.open(DB_NAME,1)
  req.onupgradeneeded=()=>{const store=req.result.createObjectStore(STORE,{keyPath:'id'});store.createIndex('owner','owner')}
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(new RecordStoreError('이 브라우저의 보관함을 열지 못했습니다. 사생활 보호 창에서는 보관할 수 없습니다. 파일로 내려받아 주세요.'))
 })
}
async function tx<T>(factory:IDBFactory,mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await open(factory)
 try{
  return await new Promise<T>((resolve,reject)=>{
   const t=db.transaction(STORE,mode),req=run(t.objectStore(STORE))
   t.oncomplete=()=>resolve(req.result)
   t.onerror=t.onabort=()=>reject(new RecordStoreError('보관함에 저장하지 못했습니다. 파일로 내려받아 주세요.'))
  })
 }finally{db.close()}
}

export class RecordStore {
 constructor(private owner:string,private factory:IDBFactory=indexedDB){}
 async list(caseId?:string):Promise<StoredAnalysis[]>{
  const all=await tx<StoredAnalysis[]>(this.factory,'readonly',s=>s.index('owner').getAll(this.owner))
  return all.filter(a=>!caseId||a.caseId===caseId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
 }
 async put(input:Omit<StoredAnalysis,'id'|'owner'|'createdAt'>&{id?:string;createdAt?:string}):Promise<StoredAnalysis>{
  const value:StoredAnalysis={...input,id:input.id||crypto.randomUUID(),owner:this.owner,createdAt:input.createdAt||new Date().toISOString()}
  await tx(this.factory,'readwrite',s=>s.put(value))
  return value
 }
 async remove(id:string):Promise<void>{
  const found=await tx<StoredAnalysis|undefined>(this.factory,'readonly',s=>s.get(id))
  if(found&&found.owner===this.owner)await tx(this.factory,'readwrite',s=>s.delete(id))
 }
 /** 이 교사가 이 브라우저에 보관한 분석을 모두 지운다. */
 async clear():Promise<number>{
  const mine=await this.list()
  for(const a of mine)await tx(this.factory,'readwrite',s=>s.delete(a.id))
  return mine.length
 }
}

export function toFile(a:StoredAnalysis):AnalysisFile{
 const {owner:_owner,...analysis}=a
 return {format:FILE_FORMAT,version:1,exported_at:new Date().toISOString(),analysis}
}
/** 내려받은 파일 내용을 확인한다. 형식이 맞지 않으면 불러오지 않는다. */
export function fromFile(text:string):Omit<StoredAnalysis,'owner'>{
 let data:Partial<AnalysisFile>|null=null
 try{data=JSON.parse(text)}catch{/* 아래에서 안내 */}
 const a=data?.analysis
 if(data?.format!==FILE_FORMAT||data.version!==1||!a||typeof a.studentNumber!=='string'||!isRecordReport(a.report))throw new RecordStoreError('학생부 분석 백업 파일이 아닙니다. 이 화면에서 내려받은 .json 파일을 골라 주세요.')
 return {id:typeof a.id==='string'&&a.id?a.id:crypto.randomUUID(),caseId:String(a.caseId||''),studentNumber:a.studentNumber,studentName:String(a.studentName||''),grade:Number(a.grade)||0,targetMajor:String(a.targetMajor||''),fileName:String(a.fileName||''),createdAt:typeof a.createdAt==='string'&&a.createdAt?a.createdAt:new Date().toISOString(),report:a.report}
}
export const fileStem=(a:Pick<StoredAnalysis,'studentNumber'|'createdAt'>)=>`학생부분석_${a.studentNumber||'학생'}_${a.createdAt.slice(0,10)}`
