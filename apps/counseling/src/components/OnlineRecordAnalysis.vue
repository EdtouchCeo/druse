<script setup lang="ts">
import {computed,onMounted,ref,shallowRef,watch} from 'vue'
import {AlertCircle,BookOpen,ChevronRight,Download,EyeOff,FileDown,FileText,FolderOpen,LoaderCircle,Printer,RotateCcw,ShieldCheck,Sparkles,Trash2,Upload,X} from 'lucide-vue-next'
import {detectNames,extractPdf,findLeaks,isFullName,OnlineRecordError,prepareForAi,type ExtractedRecord,type PreparedText} from '../lib/onlineRecord'
import {planParts,runAnalysis,type PartOutput} from '../lib/recordAnalysis'
import {SELF_REPORT_EXT,SelfReportError,parseSelfReportFile,type SelfReport} from '../lib/selfReport'
import {SELF_NOTE,differsFromStudent,selfReportToPages} from '../lib/selfAnalysis'
import {filledGradeRows,gradeLevelOf,rowsFromCourses,type GradeRow} from '../lib/gradeTable'
import {withGrade} from '../lib/admissionAdvice'
import GradeEditor from './GradeEditor.vue'
import type {StrategyDraft} from '../lib/strategyDraft'
import {currentOwner,fileStem,fromFile,RecordStore,RecordStoreError,toFile,type StoredAnalysis} from '../lib/recordStore'
import {buildReportHtml,buildStudentGuideHtml,REPORT_CSS,reportSections} from '../lib/recordReport'
import explorer from '../assets/daeryuni/pose_explore.webp'
import maker from '../assets/daeryuni/pose_maker.webp'

const props=defineProps<{caseId:string;studentNumber:string;studentName:string;grade:number;targetMajor:string;locked:boolean}>()
// 전략 초안은 교사가 이 단추를 눌렀을 때에만 전략 수립 화면으로 넘어간다. 분석 보고서는 넘기지 않는다.
const emit=defineEmits<{strategy:[draft:StrategyDraft]}>()

type Stage='pick'|'reading'|'ready'|'running'|'done'
// 다시 시도할 때 쓰는 보낸 글과 부분 결과. 이 탭을 닫을 때까지만 메모리에 둔다. 보관함·서버에 저장하지 않는다.
interface Working {analysisId:string;text:string;outputs:PartOutput[];self?:{grade:ReturnType<typeof gradeLevelOf>;graded:boolean}}
const working=(globalThis as {__drRecordWorking?:Map<string,Working>}).__drRecordWorking??=new Map<string,Working>()

const stage=ref<Stage>('pick'),fileName=ref(''),error=ref(''),notice=ref(''),progress=ref(''),password=ref(''),needPassword=ref(false),agreed=ref(false),dragging=ref(0)
const extracted=shallowRef<ExtractedRecord|null>(null),prepared=shallowRef<PreparedText|null>(null)
const extraWords=ref<string[]>([]),maskInput=ref('')
const saved=shallowRef<StoredAnalysis[]>([]),current=shallowRef<StoredAnalysis|null>(null),totalSaved=ref(0)
const activeSection=ref('summary'),showIdentity=ref(true),kept=ref(true),confirming=ref<''|'one'|'all'>('')
const selfInput=ref<HTMLInputElement|null>(null),fileInput=ref<HTMLInputElement|null>(null),importInput=ref<HTMLInputElement|null>(null),previewBox=ref<HTMLElement|null>(null),pending=shallowRef<File|null>(null)
let controller:AbortController|null=null
const store=()=>new RecordStore(currentOwner())
// 본문의 이름을 지우려면 온전한 이름이 있어야 한다. 전략실의 이름, 학생부 성명 칸에서 찾은 이름, 교사가 여기서 적어 준 이름을 함께 쓴다.
// 여기서 적은 이름은 이 화면의 메모리에만 두고 저장하거나 보내지 않는다.
const foundNames=ref<string[]>([]),typedName=ref('')
// 학생이 직접 쓴 학교생활종합 보고서(.drsr)를 올렸을 때. 보고서와 담임이 넣은 성적은 이 화면의 메모리에만 둔다.
const selfReport=shallowRef<SelfReport|null>(null),gradeRows=ref<GradeRow[]>([])
const known=computed(()=>({name:props.studentName,studentNumber:props.studentNumber,extra:extraWords.value,aliases:[...foundNames.value,typedName.value.trim()]}))
const needName=computed(()=>!isFullName(props.studentName)&&!foundNames.value.length&&!isFullName(typedName.value))

onMounted(()=>{
 if(document.getElementById('rr-style'))return
 const style=document.createElement('style');style.id='rr-style';style.textContent=REPORT_CSS;document.head.appendChild(style)
})

async function refresh(select?:string){
 try{
  const all=await store().list()
  totalSaved.value=all.length
  saved.value=all.filter(a=>a.caseId===props.caseId||(!!props.studentNumber&&a.studentNumber===props.studentNumber))
 }catch{saved.value=[];totalSaved.value=0}
 const next=saved.value.find(a=>a.id===select)||saved.value[0]||null
 if(next){current.value=next;kept.value=true;stage.value='done'}
}
function clearInput(){selfReport.value=null;gradeRows.value=[];foundNames.value=[];typedName.value='';extracted.value=null;prepared.value=null;extraWords.value=[];maskInput.value='';agreed.value=false;needPassword.value=false;password.value='';pending.value=null;fileName.value=''}
watch(()=>props.caseId,async()=>{
 controller?.abort();clearInput();error.value='';notice.value='';confirming.value='';current.value=null;stage.value='pick';activeSection.value='summary'
 await refresh()
},{immediate:true})

const removedText=computed(()=>prepared.value?.removed.map(r=>`${r.label} ${r.count}곳`)||[])
const leaks=computed(()=>prepared.value?findLeaks(prepared.value.text,known.value):[])
const partPlan=computed(()=>prepared.value?planParts(prepared.value.text):[])
const sections=computed(()=>current.value?reportSections(current.value):[])
const sectionHtml=computed(()=>sections.value.find(s=>s.id===activeSection.value)?.html||'')
const failedParts=computed(()=>current.value?.report.parts.filter(p=>p.state==='failed')||[])
const canRetry=computed(()=>!!current.value&&failedParts.value.length>0&&working.get(props.caseId)?.analysisId===current.value.id)
const createdText=(iso:string)=>new Date(iso).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'})

const selfMismatch=computed(()=>!!selfReport.value&&differsFromStudent(selfReport.value,props.studentNumber))
function prepare(){
 agreed.value=false
 if(selfReport.value){
  const pages=selfReportToPages(selfReport.value,gradeRows.value)
  extracted.value={pages,pageCount:pages.length,emptyPages:[],ocrPages:[]}
  foundNames.value=isFullName(selfReport.value.basic.name)?[selfReport.value.basic.name]:[]
  const base=prepareForAi(pages,known.value,[],{keepPreamble:true}),text=SELF_NOTE+'\n'+base.text
  prepared.value={...base,text,chars:text.length}
  return
 }
 if(!extracted.value)return
 foundNames.value=detectNames(extracted.value.pages)
 prepared.value=prepareForAi(extracted.value.pages,known.value,extracted.value.ocrPages)
}
function setGrades(rows:GradeRow[]){gradeRows.value=rows;prepare()}
async function readSelfReport(file:File){
 error.value='';notice.value='';pending.value=file;fileName.value=file.name
 try{
  if(file.size>2*1024*1024)throw new SelfReportError('파일이 너무 큽니다. 학생이 양식에서 저장한 파일을 골라 주세요.')
  const report=parseSelfReportFile(await file.text())
  selfReport.value=report;gradeRows.value=rowsFromCourses(report.courses);extraWords.value=[]
  prepare();needPassword.value=false;stage.value='ready'
 }catch(e){selfReport.value=null;error.value=e instanceof SelfReportError?e.message:'파일을 읽지 못했습니다.';stage.value='pick'}
}
async function readFile(file:File){
 if(props.locked)return
 if(file.name.toLowerCase().endsWith(SELF_REPORT_EXT)){await readSelfReport(file);return}
 error.value='';notice.value='';pending.value=file;fileName.value=file.name;stage.value='reading';progress.value='PDF 글자를 읽는 중'
 try{
  extracted.value=await extractPdf(file,password.value,(done,total,mode)=>{progress.value=mode==='ocr'?(done?`그림에서 글자를 읽는 중 · ${done}/${total}쪽`:'글자 정보가 없는 PDF입니다. 그림에서 글자를 읽을 준비를 합니다'):`PDF 글자를 읽는 중 · ${done}/${total}쪽`})
  extraWords.value=[];prepare();needPassword.value=false;stage.value='ready'
 }catch(e){
  const err=e instanceof OnlineRecordError?e:new OnlineRecordError('UNKNOWN','PDF를 읽지 못했습니다.')
  needPassword.value=err.code==='PASSWORD';error.value=err.message;stage.value='pick'
 }
}
function choose(event:Event){const input=event.target as HTMLInputElement;const file=input.files?.[0];input.value='';if(file)void readFile(file)}
function drop(event:DragEvent){event.preventDefault();dragging.value=0;const file=event.dataTransfer?.files?.[0];if(file)void readFile(file)}
function retryPassword(){if(pending.value)void readFile(pending.value)}

function addMask(word:string){
 const w=word.replace(/\s+/g,' ').trim()
 if(w.length<2){error.value='가릴 낱말은 두 글자 이상이어야 합니다.';return}
 if(w.length>30){error.value='한 번에 30자까지만 가릴 수 있습니다. 이름이나 기관 이름처럼 짧은 낱말을 골라 주세요.';return}
 error.value=''
 if(!extraWords.value.includes(w))extraWords.value=[...extraWords.value,w]
 maskInput.value='';prepare()
}
function maskSelection(){
 const sel=window.getSelection(),text=sel?.toString()||''
 if(!text.trim()||!previewBox.value||!sel?.anchorNode||!previewBox.value.contains(sel.anchorNode)){error.value='미리보기에서 가릴 글자를 마우스로 고른 뒤 눌러 주세요.';return}
 addMask(text);sel.removeAllRanges()
}
function removeMask(word:string){extraWords.value=extraWords.value.filter(w=>w!==word);prepare()}

async function analyze(text:string,previous?:Working){
 error.value='';notice.value='';stage.value='running';controller=new AbortController();progress.value='개인정보를 지운 학생부 글을 서버 AI로 보냈습니다'
 try{
  const {report,outputs}=await runAnalysis(text,{grade:props.grade,targetMajor:props.targetMajor},{signal:controller.signal,previous:previous?.outputs,onProgress:(done,total,label)=>{progress.value=`${total}부분 가운데 ${done}부분을 마쳤습니다 · ${label}`}})
  // 학생 작성 보고서: 자료 종류를 남기고, 진학 정보의 성적 수준은 담임이 넣은 석차등급으로 다시 견준다.
  const self=previous?previous.self:selfReport.value?{grade:gradeLevelOf(gradeRows.value),graded:filledGradeRows(gradeRows.value).length>0}:undefined
  if(self){report.source='self';if(report.admissions&&(self.grade||!self.graded))report.admissions=withGrade(report.admissions,self.grade)}
  const base={caseId:props.caseId,studentNumber:props.studentNumber,studentName:props.studentName,grade:props.grade,targetMajor:props.targetMajor,fileName:fileName.value,report}
  const prior=previous?saved.value.find(a=>a.id===previous.analysisId):undefined
  let item:StoredAnalysis
  try{item=await store().put(prior?{...base,id:prior.id,createdAt:prior.createdAt,fileName:prior.fileName}:base);kept.value=true}
  catch(e){
   // 보관함을 쓸 수 없어도 결과는 화면에 보여 주고 파일로 내려받게 한다.
   item={...base,id:prior?.id||crypto.randomUUID(),owner:currentOwner(),createdAt:prior?.createdAt||new Date().toISOString()};kept.value=false
   notice.value=e instanceof RecordStoreError?e.message:'이 브라우저에 보관하지 못했습니다. 파일로 내려받아 주세요.'
  }
  working.set(props.caseId,{analysisId:item.id,text,outputs,self})
  current.value=item;activeSection.value='summary';stage.value='done'
  if(kept.value)await refresh(item.id)
  clearInput()
 }catch(e){
  error.value=e instanceof OnlineRecordError?e.message:'분석을 마치지 못했습니다. 다시 시도해 주세요.'
  stage.value=previous?'done':'ready'
 }finally{controller=null}
}
function run(){if(prepared.value&&agreed.value&&!leaks.value.length&&!needName.value&&!props.locked)void analyze(prepared.value.text)}
function retryFailed(){const w=working.get(props.caseId);if(w&&canRetry.value)void analyze(w.text,w)}
function cancel(){controller?.abort()}
function startNew(){clearInput();error.value='';notice.value='';confirming.value='';stage.value='pick'}
function backToResult(){if(current.value){clearInput();stage.value='done'}}
function pick(id:string){const found=saved.value.find(a=>a.id===id);if(found){current.value=found;activeSection.value='summary';confirming.value=''}}

function download(name:string,content:string,type:string){
 const url=URL.createObjectURL(new Blob([content],{type}))
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),1000)
}
// 요약판: 상담 자리에서 넘겨 보기 좋게 다섯 절만 싣는다.
const briefReport=ref(false)
const reportHtml=()=>buildReportHtml(current.value!,{showIdentity:showIdentity.value,brief:briefReport.value})
// 학생용 가이드: 같은 분석 결과에서 학생에게 줄 내용만 골라 인쇄한다. 판정 표시와 진학 정보는 교사가 켰을 때만 넣는다.
const guideLevels=ref(false),guideAdmissions=ref(false)
const guideHtml=()=>buildStudentGuideHtml(current.value!,{showIdentity:showIdentity.value,showLevels:guideLevels.value,showAdmissions:guideAdmissions.value})
function openPrint(html:string){
 const w=window.open('','_blank')
 if(!w){error.value='팝업이 막혀 인쇄 창을 열지 못했습니다. 팝업을 허용하거나 파일 저장 단추를 눌러 주세요.';return}
 w.document.open();w.document.write(html);w.document.close()
 w.focus();setTimeout(()=>w.print(),400)
}
function printReport(){if(current.value)openPrint(reportHtml())}
function printGuide(){if(current.value)openPrint(guideHtml())}
function saveGuideFile(){if(current.value)download(fileStem(current.value)+'_학교생활종합가이드.html',guideHtml(),'text/html;charset=utf-8')}
function saveReportFile(){if(current.value)download(fileStem(current.value)+(briefReport.value?'_보고서_요약판.html':'_보고서.html'),reportHtml(),'text/html;charset=utf-8')}
function saveBackup(){if(current.value)download(fileStem(current.value)+'_백업.json',JSON.stringify(toFile(current.value),null,1),'application/json')}
async function importBackup(event:Event){
 const input=event.target as HTMLInputElement;const file=input.files?.[0];input.value='';if(!file)return
 error.value='';notice.value=''
 try{
  if(file.size>5*1024*1024)throw new RecordStoreError('파일이 너무 큽니다. 이 화면에서 내려받은 백업(.json) 파일을 골라 주세요.')
  const a=fromFile(await file.text())
  if(props.studentNumber&&a.studentNumber!==props.studentNumber)throw new RecordStoreError(`이 파일은 학번 ${a.studentNumber} 학생의 분석입니다. 그 학생을 고른 뒤 불러와 주세요.`)
  const item=await store().put({...a,caseId:props.caseId})
  await refresh(item.id);activeSection.value='summary';notice.value='백업 파일을 이 브라우저에 불러왔습니다.'
 }catch(e){error.value=e instanceof RecordStoreError?e.message:'백업 파일을 불러오지 못했습니다.'}
}
async function removeCurrent(){
 const target=current.value;if(!target)return
 confirming.value=''
 try{await store().remove(target.id)}catch{/* 보관되지 않은 결과는 화면에서만 지운다 */}
 if(working.get(props.caseId)?.analysisId===target.id)working.delete(props.caseId)
 current.value=null;stage.value='pick';await refresh();notice.value='이 브라우저에서 분석을 삭제했습니다.'
}
async function removeAll(){
 confirming.value=''
 try{const n=await store().clear();working.clear();current.value=null;stage.value='pick';await refresh();notice.value=`이 브라우저에 보관된 분석 ${n}건을 모두 삭제했습니다.`}
 catch(e){error.value=e instanceof RecordStoreError?e.message:'삭제하지 못했습니다.'}
}
</script>

<template>
<section class="online-record" aria-labelledby="online-record-title">
 <header class="or-hero">
  <img :src="explorer" alt="" width="84" height="126" class="or-hero-img">
  <div>
   <span class="or-eyebrow">서버 AI 분석 · 결과는 이 브라우저에만 보관</span>
   <h2 id="online-record-title">학생부 PDF 분석</h2>
   <p>평가 요소 10개를 원문 근거와 함께 살피고, 상담에 쓸 학생 성장 전략 보고서를 만듭니다.</p>
  </div>
  <ol class="or-steps" aria-label="분석 순서">
   <li :class="{on:stage==='pick'||stage==='reading',done:['ready','running','done'].includes(stage)}"><span>1</span>PDF 선택</li>
   <li :class="{on:stage==='ready',done:['running','done'].includes(stage)}"><span>2</span>보낼 글 확인</li>
   <li :class="{on:stage==='running'||stage==='done'}"><span>3</span>성장 전략 보고서</li>
  </ol>
 </header>

 <div v-if="error" class="or-alert" role="alert"><AlertCircle :size="19"/><span>{{error}}</span><button class="icon-button" aria-label="오류 안내 닫기" @click="error=''"><X :size="16"/></button></div>
 <div v-if="notice" class="or-notice" role="status"><ShieldCheck :size="19"/><span>{{notice}}</span><button class="icon-button" aria-label="안내 닫기" @click="notice=''"><X :size="16"/></button></div>

 <!-- 1. PDF 선택 -->
 <div v-if="stage==='pick'||stage==='reading'" class="or-drop" :class="{active:dragging>0}" @dragenter.prevent="dragging++" @dragover.prevent @dragleave="dragging=Math.max(0,dragging-1)" @drop="drop">
  <template v-if="stage==='reading'"><LoaderCircle class="spin" :size="30"/><strong>{{progress}}</strong><small>파일은 이 브라우저에서만 읽습니다.</small></template>
  <template v-else>
   <Upload :size="30"/>
   <strong>{{dragging?'여기에 놓으세요':'학생부 PDF나 학생이 쓴 보고서 파일을 끌어 놓거나 선택하세요'}}</strong>
   <small>나이스에서 내려받은 원본 PDF · 20MB, 80쪽 이하</small>
   <div class="or-pick-actions">
    <button class="primary" :disabled="locked" @click="fileInput?.click()"><FileText :size="17"/>PDF 파일 선택</button>
    <button class="secondary" :disabled="locked" @click="selfInput?.click()"><BookOpen :size="17"/>학생 작성 보고서 파일 선택</button>
    <button class="secondary" @click="importInput?.click()"><FolderOpen :size="17"/>백업 파일 불러오기</button>
    <button v-if="current" class="text-button" @click="backToResult">보관된 보고서 보기</button>
   </div>
   <div v-if="needPassword" class="or-password"><label>PDF 비밀번호<input v-model="password" type="password" autocomplete="off" @keydown.enter.prevent="retryPassword"></label><button class="secondary" :disabled="!password" @click="retryPassword">열기</button></div>
   <p v-if="locked" class="or-note">확정한 회차에서는 새로 분석할 수 없습니다. 새 회차를 만들어 주세요.</p>
   <p class="or-note">PDF 파일은 올리지 않습니다. 개인정보를 지운 글만 AI로 보내고, 분석 결과는 이 브라우저에만 둡니다.</p>
  </template>
  <input ref="fileInput" class="hidden" type="file" accept=".pdf,application/pdf" aria-label="학생부 PDF 파일" @change="choose">
  <input ref="selfInput" class="hidden" type="file" :accept="SELF_REPORT_EXT" aria-label="학생이 쓴 학교생활종합 보고서 파일" @change="choose">
 </div>
 <input ref="importInput" class="hidden" type="file" accept=".json,application/json" aria-label="학생부 분석 백업 파일" @change="importBackup">

 <!-- 2. 보낼 글 확인 -->
 <div v-if="stage==='ready'&&prepared&&extracted" class="or-card or-check">
  <div v-if="selfReport" class="or-file"><BookOpen :size="22"/><div><strong>{{fileName}}</strong><small>학생이 쓴 학교생활종합 보고서 · 이수 과목 {{selfReport.courses.length}}개 · 과목별 탐구 {{selfReport.inquiries.length}}건 · 창체 활동 {{selfReport.activities.length}}건 · 책 {{selfReport.books.length}}권 · 보낼 글 {{prepared.chars.toLocaleString()}}자 · AI 요청 {{partPlan.length}}번</small></div><button class="text-button" @click="startNew">다른 파일</button></div>
  <div v-else class="or-file"><FileText :size="22"/><div><strong>{{fileName}}</strong><small>{{extracted.pageCount}}쪽 읽음<template v-if="extracted.emptyPages.length"> · 글자가 없는 쪽 {{extracted.emptyPages.join(', ')}}</template> · 보낼 글 {{prepared.chars.toLocaleString()}}자 · AI 요청 {{partPlan.length}}번</small></div><button class="text-button" @click="startNew">다른 PDF</button></div>
  <p v-if="selfMismatch" class="warn or-ocr" role="alert"><strong>다른 학생의 보고서일 수 있습니다.</strong> 보고서에 적힌 학년·반·번호({{selfReport!.basic.grade}}학년 {{selfReport!.basic.classNo}}반 {{selfReport!.basic.number}}번)가 지금 고른 학생의 학번({{studentNumber}})과 다릅니다. 맞는 학생인지 확인해 주세요.</p>
  <GradeEditor v-if="selfReport" :model-value="gradeRows" :grade="grade" @update:model-value="setGrades"/>
  <p v-if="extracted.ocrPages.length" class="warn or-ocr" role="note"><strong>그림에서 글자를 읽은 쪽: {{extracted.ocrPages.join(', ')}}</strong> 인쇄해서 만든 PDF나 스캔본이어서 글자를 그림에서 읽었습니다. 표의 숫자·과목명과 영어 낱말이 틀리게 읽혔을 수 있고, 틀리게 읽힌 이름은 자동으로 가려지지 않을 수 있습니다. 아래 보낼 글에서 이름이 남았는지 확인하고, 남아 있으면 직접 가려 주세요. 나이스의 저장 버튼으로 받은 PDF를 쓰면 더 정확합니다.</p>

  <div v-if="!isFullName(studentName)&&!foundNames.length" class="or-alert or-name" role="alert">
   <AlertCircle :size="19"/>
   <label>학생 이름을 알 수 없어 본문에 적힌 이름을 지우지 못합니다. {{selfReport?'보고서를 쓴':'학생부에 적힌'}} 학생 이름을 적어 주세요. 이름은 가리는 데만 쓰고 저장하거나 보내지 않습니다.
    <input v-model="typedName" type="text" placeholder="예: 홍길동" autocomplete="off" aria-label="가릴 학생 이름" @change="prepare" @keydown.enter.prevent="prepare"></label>
  </div>
  <div class="or-privacy">
   <h3><ShieldCheck :size="18"/>자동으로 지운 정보</h3>
   <ul class="or-chips"><li v-for="item in removedText" :key="item">{{item}}</li><li v-if="!removedText.length" class="warn">자동으로 지운 정보가 없습니다. 아래 글을 꼭 확인해 주세요.</li></ul>
   <p v-if="prepared.truncated" class="warn">분량이 많아 앞부분 {{prepared.chars.toLocaleString()}}자만 보냅니다.</p>
  </div>

  <div class="or-send">
   <h3>AI로 보낼 글 전체</h3>
   <p class="or-note">아래 글이 그대로 전송됩니다. 다른 학생·교사 이름처럼 남은 개인정보가 보이면 마우스로 고른 뒤 ‘고른 글자 가리기’를 누릅니다.</p>
   <pre ref="previewBox" class="or-sendtext" tabindex="0" aria-label="AI로 보낼 글 전체">{{prepared.text}}</pre>
   <div class="or-mask">
    <button class="secondary" @click="maskSelection"><EyeOff :size="16"/>고른 글자 가리기</button>
    <label class="or-mask-input">가릴 낱말<input v-model="maskInput" type="text" placeholder="예: 김철수" autocomplete="off" @keydown.enter.prevent="addMask(maskInput)"></label>
    <button class="secondary" :disabled="!maskInput.trim()" @click="addMask(maskInput)">가리기</button>
   </div>
   <ul v-if="extraWords.length" class="or-chips or-masked" aria-label="직접 가린 낱말"><li v-for="w in extraWords" :key="w">{{w}}<button :aria-label="w+' 가리기 취소'" @click="removeMask(w)"><X :size="13"/></button></li></ul>
  </div>

  <div v-if="leaks.length" class="or-alert or-leak" role="alert"><AlertCircle :size="19"/><span>개인정보가 남아 있어 보낼 수 없습니다: <template v-for="(l,i) in leaks" :key="l.label">{{i?', ':''}}{{l.label}}(“{{l.sample}}”)</template>. 위에서 해당 글자를 가려 주세요.</span></div>
  <label class="check-label or-agree"><input v-model="agreed" type="checkbox" :disabled="leaks.length>0||needName">보낼 글을 확인했고, 개인정보를 지운 {{selfReport?'보고서':'학생부'}} 글이 서버 AI로 전송됨을 확인했습니다.</label>
  <div class="or-actions"><button class="primary" :disabled="!agreed||locked||leaks.length>0||needName" @click="run"><Sparkles :size="17"/>분석 시작</button><small>부분별로 나눠 분석합니다. 보통 2~4분 걸립니다.</small></div>
 </div>

 <!-- 분석 중 -->
 <div v-if="stage==='running'" class="or-card or-running" role="status" aria-live="polite">
  <img :src="maker" alt="" width="150" height="120">
  <div><strong><LoaderCircle class="spin" :size="18"/>{{progress}}</strong><p>창을 닫거나 다른 학생을 고르면 분석이 멈춥니다.</p><button class="secondary compact" @click="cancel">분석 취소</button></div>
 </div>

 <!-- 3. 종합 보고서 -->
 <template v-if="stage==='done'&&current">
  <div class="or-card or-report-head">
   <div class="or-report-meta">
    <strong>{{current.studentNumber}} {{current.studentName}}</strong>
    <label v-if="saved.length>1" class="or-saved-pick">보관된 분석<select :value="current.id" @change="pick(($event.target as HTMLSelectElement).value)"><option v-for="a in saved" :key="a.id" :value="a.id">{{createdText(a.createdAt)}}</option></select></label>
    <small v-else>{{createdText(current.createdAt)}} 분석</small>
    <span class="or-kept" :class="{off:!kept}">{{kept?'이 브라우저에 보관됨':'보관되지 않음 · 파일로 내려받으세요'}}</span>
   </div>
   <div class="or-toolbar">
    <button class="primary" @click="printReport"><Printer :size="17"/>인쇄·PDF 저장</button>
    <button class="secondary" @click="saveReportFile"><FileDown :size="17"/>보고서 파일 저장</button>
    <button class="secondary" @click="saveBackup"><Download :size="17"/>백업 파일 저장</button>
    <label class="check-label or-identity"><input v-model="showIdentity" type="checkbox">보고서에 이름·학번 표시</label>
    <label class="check-label or-identity" title="한 장 요약, 학년별 흐름, 진학 정보 요약, 남은 학기 제안, 상담 질문지만 싣습니다."><input v-model="briefReport" type="checkbox">요약판으로 인쇄·저장</label>
   </div>
   <p class="or-note or-printhint">요약판은 한 장 요약, 학년별 흐름, 진학 정보 요약, 남은 학기 제안, 상담 질문지만 싣습니다. 인쇄 창에서 ‘머리글과 바닥글’을 끄면 쪽 위아래의 날짜와 주소가 사라집니다.</p>
   <div class="or-toolbar or-guide" role="group" aria-label="학생용 학교생활종합 가이드">
    <strong><BookOpen :size="17"/>학생에게 줄 가이드</strong>
    <button class="secondary" @click="printGuide"><Printer :size="17"/>학생용 가이드 인쇄</button>
    <button class="secondary" @click="saveGuideFile"><FileDown :size="17"/>가이드 파일 저장</button>
    <label class="check-label or-identity"><input v-model="guideLevels" type="checkbox">평가 요소별 결과 넣기</label>
    <label class="check-label or-identity"><input v-model="guideAdmissions" type="checkbox">진학 정보 넣기</label>
   </div>
   <div v-if="failedParts.length" class="or-partial"><AlertCircle :size="18"/><span>분석하지 못한 부분이 있습니다: {{failedParts.map(p=>p.label).join(', ')}}</span><button v-if="canRetry" class="secondary compact" :disabled="locked" @click="retryFailed"><RotateCcw :size="15"/>이 부분만 다시 분석</button><small v-else>다시 분석하려면 PDF를 새로 올려 주세요.</small></div>
  </div>

  <div class="or-card or-next">
   <div><h3>다음 단계 · 전략 수립</h3>
    <p v-if="current.report.strategy">학생부만으로 쓴 전략 초안이 준비되어 있습니다. 가져가서 고친 뒤 저장하면 그 전략만 학교 서버에 저장됩니다. 분석 보고서는 계속 이 브라우저에만 둡니다.</p>
    <p v-else>이 분석에는 전략 초안이 없습니다. {{canRetry?'‘이 부분만 다시 분석’으로 다시 만들거나, ':''}}학생부 PDF를 다시 분석하면 전략 초안을 함께 만듭니다. 초안 없이 전략을 직접 써도 됩니다.</p>
   </div>
   <button class="primary" :disabled="locked||!current.report.strategy" @click="current.report.strategy&&emit('strategy',current.report.strategy)"><ChevronRight :size="17"/>전략 초안 가져가기</button>
  </div>

  <nav class="or-tabs" aria-label="보고서 차례">
   <button v-for="(s,i) in sections" :key="s.id" :class="{on:activeSection===s.id}" :aria-current="activeSection===s.id?'true':undefined" @click="activeSection=s.id"><span>{{i+1}}</span>{{s.title}}</button>
  </nav>
  <!-- 본문은 recordReport가 모든 값을 이스케이프해 만든 HTML이다. -->
  <article class="or-card or-report rr" :aria-label="sections.find(s=>s.id===activeSection)?.title" v-html="sectionHtml"></article>

  <div class="or-card or-keep">
   <h3><ShieldCheck :size="18"/>보관과 삭제</h3>
   <p>분석 결과는 이 브라우저에만 보관되며 학교 서버나 AI로 보내지 않습니다. 다른 PC에서 보려면 ‘백업 파일 저장’으로 내려받아 그 PC에서 불러옵니다. 여럿이 쓰는 PC에서는 내려받은 뒤 삭제해 주세요.</p>
   <div class="or-toolbar">
    <button class="secondary" :disabled="locked" @click="startNew"><RotateCcw :size="16"/>새 PDF로 분석</button>
    <button class="secondary" @click="importInput?.click()"><FolderOpen :size="16"/>백업 파일 불러오기</button>
    <button class="secondary or-danger" @click="confirming='one'"><Trash2 :size="16"/>이 분석 삭제</button>
    <button v-if="totalSaved>1" class="text-button or-danger" @click="confirming='all'">이 브라우저의 분석 {{totalSaved}}건 모두 삭제</button>
   </div>
   <div v-if="confirming" class="or-confirm" role="alertdialog" aria-label="삭제 확인">
    <span>{{confirming==='one'?'이 분석을 이 브라우저에서 삭제합니다. 내려받은 파일은 지워지지 않습니다.':`이 브라우저에 보관된 분석 ${totalSaved}건을 모두 삭제합니다.`}}</span>
    <button class="primary or-danger-fill" @click="confirming==='one'?removeCurrent():removeAll()">삭제</button><button class="secondary" @click="confirming=''">취소</button>
   </div>
  </div>
  <p class="or-foot">AI 분석은 교사의 판단을 돕는 자료입니다. 점수나 합격 가능성을 나타내지 않습니다. ‘원문 대조 필요’ 표시는 인용문이 보낸 글에서 그대로 확인되지 않았다는 뜻입니다.</p>
 </template>

 <details class="or-local"><summary>교사 PC에서만 분석하려면</summary><p>학생부를 외부로 보내지 않으려면 로컬 앱(Ollama 모델 필요)을 사용합니다.</p><div class="button-row"><a class="secondary" href="/counseling/downloads/daeryun-counseling-local.zip" download><Download :size="16"/>로컬 앱 내려받기</a><a class="text-button" href="/counseling/guide.html#local-analysis" target="_blank" rel="noopener noreferrer">설치 안내</a></div></details>
</section>
</template>
