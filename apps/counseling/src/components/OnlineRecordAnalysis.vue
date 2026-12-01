<script setup lang="ts">
import {computed,ref,shallowRef,watch} from 'vue'
import {AlertCircle,Check,ClipboardCheck,Download,FileText,LoaderCircle,Printer,RotateCcw,ShieldCheck,Sparkles,Upload,X} from 'lucide-vue-next'
import {analyzeRecord,analysisAsText,extractPdf,OnlineRecordError,prepareForAi,type ExtractedRecord,type PreparedText,type RecordAnalysis,type Level} from '../lib/onlineRecord'
import explorer from '../assets/daeryuni/pose_explore.webp'
import maker from '../assets/daeryuni/pose_maker.webp'
import sparkle from '../assets/daeryuni/face_sparkle.webp'
import thinking from '../assets/daeryuni/face_thinking.webp'

const props=defineProps<{caseId:string;studentNumber:string;studentName:string;grade:number;targetMajor:string;locked:boolean}>()
const emit=defineEmits<{apply:[value:{strengths:string;gaps:string}]}>()

type Stage='pick'|'reading'|'ready'|'running'|'done'
interface Saved {stage:Stage;fileName:string;extracted:ExtractedRecord|null;prepared:PreparedText|null;result:RecordAnalysis|null;finishedAt:string}
// 결과는 이 탭을 닫을 때까지만 둔다. 온라인 기록·브라우저 저장소에 남기지 않는다.
const memory=(globalThis as {__drRecordMemory?:Map<string,Saved>}).__drRecordMemory??=new Map<string,Saved>()

const stage=ref<Stage>('pick'),fileName=ref(''),error=ref(''),progress=ref(''),password=ref(''),needPassword=ref(false),agreed=ref(false),dragging=ref(0),applied=ref(false)
const extracted=shallowRef<ExtractedRecord|null>(null),prepared=shallowRef<PreparedText|null>(null),result=shallowRef<RecordAnalysis|null>(null),finishedAt=ref('')
const fileInput=ref<HTMLInputElement|null>(null),pending=shallowRef<File|null>(null)
let controller:AbortController|null=null

function restore(){
 const saved=memory.get(props.caseId)
 stage.value=saved?.stage==='running'||saved?.stage==='reading'?'pick':saved?.stage||'pick'
 fileName.value=saved?.fileName||'';extracted.value=saved?.extracted||null;prepared.value=saved?.prepared||null;result.value=saved?.result||null;finishedAt.value=saved?.finishedAt||''
 error.value='';agreed.value=false;applied.value=false;needPassword.value=false;password.value=''
}
function remember(){memory.set(props.caseId,{stage:stage.value,fileName:fileName.value,extracted:extracted.value,prepared:prepared.value,result:result.value,finishedAt:finishedAt.value})}
watch(()=>props.caseId,()=>{controller?.abort();restore()},{immediate:true})

const levelClass=(level:Level)=>({'두드러짐':'strong','양호':'good','보완 필요':'gap','근거 부족':'none'})[level]
const competencyRows=computed(()=>result.value?[
 {key:'academic',label:'학업역량',hint:'학업 성취·태도·탐구력',value:result.value.competencies.academic},
 {key:'career',label:'진로역량',hint:'교과 이수 노력·진로 탐색',value:result.value.competencies.career},
 {key:'community',label:'공동체역량',hint:'협업·나눔·성실·리더십',value:result.value.competencies.community},
]:[])
const removedText=computed(()=>prepared.value?.removed.map(r=>`${r.label} ${r.count}곳`)||[])
const previewText=computed(()=>prepared.value?prepared.value.text.slice(0,2400):'')

async function readFile(file:File){
 if(props.locked)return
 error.value='';pending.value=file;fileName.value=file.name;stage.value='reading';progress.value='PDF 글자를 읽는 중'
 try{
  extracted.value=await extractPdf(file,password.value,(done,total)=>{progress.value=`PDF 글자를 읽는 중 · ${done}/${total}쪽`})
  prepared.value=prepareForAi(extracted.value.pages,{name:props.studentName,studentNumber:props.studentNumber})
  needPassword.value=false;stage.value='ready';result.value=null;agreed.value=false
 }catch(e){
  const err=e instanceof OnlineRecordError?e:new OnlineRecordError('UNKNOWN','PDF를 읽지 못했습니다.')
  needPassword.value=err.code==='PASSWORD';error.value=err.message;stage.value='pick'
 }finally{remember()}
}
function choose(event:Event){const input=event.target as HTMLInputElement;const file=input.files?.[0];input.value='';if(file)void readFile(file)}
function drop(event:DragEvent){event.preventDefault();dragging.value=0;const file=event.dataTransfer?.files?.[0];if(file)void readFile(file)}
function retryPassword(){if(pending.value)void readFile(pending.value)}

async function run(){
 if(!prepared.value||!agreed.value||props.locked)return
 error.value='';stage.value='running';controller=new AbortController()
 const started=Date.now();progress.value='개인정보를 지운 학생부 글을 서버 AI로 보냈습니다'
 const timer=setInterval(()=>{const s=Math.round((Date.now()-started)/1000);progress.value=s<20?'학업·진로·공동체 역량의 근거를 찾는 중':s<60?'강점과 보완점을 정리하는 중':'거의 끝났습니다. 학생부가 길면 2~3분 걸립니다'},4000)
 try{
  result.value=await analyzeRecord(prepared.value.text,{grade:props.grade,targetMajor:props.targetMajor},{signal:controller.signal})
  finishedAt.value=new Date().toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'});stage.value='done';applied.value=false
 }catch(e){
  error.value=e instanceof OnlineRecordError?e.message:'분석을 마치지 못했습니다. 다시 시도해 주세요.';stage.value='ready'
 }finally{clearInterval(timer);controller=null;remember()}
}
function cancel(){controller?.abort()}
function reset(){memory.delete(props.caseId);restore()}
function applyToStrategy(){if(!result.value)return;emit('apply',analysisAsText(result.value));applied.value=true}

const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!)
function printReport(){
 const a=result.value;if(!a)return
 const quotes=(q:{text:string;verified?:boolean}[])=>q.length?`<ul class="q">${q.map(x=>`<li>“${esc(x.text)}”${x.verified?'':' <em>(원문 대조 필요)</em>'}</li>`).join('')}</ul>`:''
 const comp=competencyRows.value.map(r=>`<section class="c"><h3>${r.label} <span>${esc(r.value.level)}</span></h3><p>${esc(r.value.comment)}</p>${quotes(r.value.evidence)}</section>`).join('')
 const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>학생부 분석 · ${esc(props.studentNumber)}</title><style>
 body{font-family:'Malgun Gothic',sans-serif;color:#0f172a;margin:32px;line-height:1.75;word-break:keep-all}h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;color:#1e3a6b;border-bottom:2px solid #1e3a6b;padding-bottom:4px;margin:26px 0 10px}h3{font-size:15px;margin:12px 0 4px}h3 span{font-size:12px;border:1px solid #94a3b8;border-radius:10px;padding:1px 8px;margin-left:6px}.meta{color:#475569;font-size:13px}.q{color:#334155;font-size:13px}.q em{color:#b45309}.c{break-inside:avoid}li{margin:3px 0}p{margin:4px 0}@page{size:A4;margin:16mm}@media print{body{margin:0}}
 </style></head><body><h1>학생부 분석 자료 (교사용)</h1><p class="meta">${esc(props.studentNumber)} ${esc(props.studentName||'')} · 분석 ${esc(finishedAt.value)} · 서버 AI 분석 결과이므로 원문과 대조한 뒤 사용합니다.</p>
 <h2>요약</h2><p>${esc(a.summary)}</p><h2>역량별 진단</h2>${comp}
 <h2>강점</h2>${a.strengths.map(s=>`<h3>${esc(s.title)}</h3><p>${esc(s.detail)}</p>${quotes(s.evidence)}`).join('')}
 <h2>보완점과 방법</h2>${a.improvements.map(s=>`<h3>${esc(s.title)}</h3><p>${esc(s.detail)}</p><p><b>방법</b> ${esc(s.action)}</p>`).join('')}
 <h2>항목별 해석</h2>${a.areas.map(s=>`<h3>${esc(s.name)}</h3><p>${esc(s.finding)}</p>${quotes(s.evidence)}`).join('')}
 <h2>활동 제안</h2><ul>${a.suggestions.map(s=>`<li><b>${esc(s.title)}</b> ${esc(s.how)}</li>`).join('')}</ul>
 <h2>상담·면접 질문</h2><ol>${a.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol>
 ${a.cautions.length?`<h2>원문과 대조할 점</h2><ul>${a.cautions.map(q=>`<li>${esc(q)}</li>`).join('')}</ul>`:''}
 <script>window.onload=function(){window.print()}<\/script></body></html>`
 const w=window.open('','_blank');if(!w){error.value='팝업이 막혀 인쇄 창을 열지 못했습니다. 팝업을 허용한 뒤 다시 눌러 주세요.';return}
 w.document.open();w.document.write(html);w.document.close()
}
</script>

<template>
<section class="online-record" aria-labelledby="online-record-title">
 <header class="or-hero">
  <img :src="explorer" alt="" width="84" height="126" class="or-hero-img">
  <div>
   <span class="or-eyebrow">서버 AI 분석</span>
   <h2 id="online-record-title">학생부 PDF 분석</h2>
   <p>학생부 PDF를 올리면 학업·진로·공동체 역량을 원문 근거와 함께 정리합니다.</p>
  </div>
  <ol class="or-steps" aria-label="분석 순서">
   <li :class="{on:stage==='pick'||stage==='reading',done:['ready','running','done'].includes(stage)}"><span>1</span>PDF 선택</li>
   <li :class="{on:stage==='ready',done:['running','done'].includes(stage)}"><span>2</span>보낼 내용 확인</li>
   <li :class="{on:stage==='running'||stage==='done'}"><span>3</span>분석 결과</li>
  </ol>
 </header>

 <div v-if="error" class="or-alert" role="alert"><AlertCircle :size="19"/><span>{{error}}</span><button class="icon-button" aria-label="오류 안내 닫기" @click="error=''"><X :size="16"/></button></div>

 <!-- 1. PDF 선택 -->
 <div v-if="stage==='pick'||stage==='reading'" class="or-drop" :class="{active:dragging>0}" @dragenter.prevent="dragging++" @dragover.prevent @dragleave="dragging=Math.max(0,dragging-1)" @drop="drop">
  <template v-if="stage==='reading'"><LoaderCircle class="spin" :size="30"/><strong>{{progress}}</strong><small>파일은 이 브라우저에서만 읽습니다.</small></template>
  <template v-else>
   <Upload :size="30"/>
   <strong>{{dragging?'여기에 놓으세요':'학생부 PDF를 끌어 놓거나 선택하세요'}}</strong>
   <small>나이스에서 내려받은 원본 PDF · 20MB, 80쪽 이하</small>
   <button class="primary" :disabled="locked" @click="fileInput?.click()"><FileText :size="17"/>PDF 파일 선택</button>
   <div v-if="needPassword" class="or-password"><label>PDF 비밀번호<input v-model="password" type="password" autocomplete="off" @keydown.enter.prevent="retryPassword"></label><button class="secondary" :disabled="!password" @click="retryPassword">열기</button></div>
   <p v-if="locked" class="or-note">확정한 회차에서는 분석할 수 없습니다. 새 회차를 만들어 주세요.</p>
  </template>
  <input ref="fileInput" class="hidden" type="file" accept=".pdf,application/pdf" aria-label="학생부 PDF 파일" @change="choose">
 </div>

 <!-- 2. 보낼 내용 확인 -->
 <div v-if="stage==='ready'&&prepared&&extracted" class="or-card or-check">
  <div class="or-file"><FileText :size="22"/><div><strong>{{fileName}}</strong><small>{{extracted.pageCount}}쪽 읽음<template v-if="extracted.emptyPages.length"> · 글자가 없는 쪽 {{extracted.emptyPages.join(', ')}}</template> · 보낼 글 {{prepared.chars.toLocaleString()}}자</small></div><button class="text-button" @click="reset">다른 PDF</button></div>
  <div class="or-privacy">
   <h3><ShieldCheck :size="18"/>서버 AI로 보내기 전에 지운 정보</h3>
   <ul class="or-chips"><li v-for="item in removedText" :key="item">{{item}}</li><li v-if="!removedText.length" class="warn">자동으로 지운 정보가 없습니다. 아래 미리보기를 꼭 확인해 주세요.</li></ul>
   <p>PDF 파일은 올리지 않고, 개인정보를 지운 글만 Claude 서버 AI로 보냅니다. 분석 결과는 이 화면에만 있고 온라인 기록에 저장되지 않습니다.</p>
   <p v-if="prepared.truncated" class="warn">분량이 많아 앞부분 {{prepared.chars.toLocaleString()}}자만 보냅니다.</p>
   <details class="or-preview"><summary>보낼 글 미리보기</summary><pre>{{previewText}}<template v-if="prepared.text.length>previewText.length">…</template></pre></details>
  </div>
  <label class="check-label or-agree"><input v-model="agreed" type="checkbox">개인정보를 지운 학생부 글이 서버 AI로 전송됨을 확인했습니다.</label>
  <div class="or-actions"><button class="primary" :disabled="!agreed||locked" @click="run"><Sparkles :size="17"/>분석 시작</button><small>보통 1~2분 걸립니다.</small></div>
 </div>

 <!-- 분석 중 -->
 <div v-if="stage==='running'" class="or-card or-running" role="status" aria-live="polite">
  <img :src="maker" alt="" width="150" height="120">
  <div><strong><LoaderCircle class="spin" :size="18"/>{{progress}}</strong><p>창을 닫거나 다른 학생을 고르면 분석이 멈춥니다.</p><button class="secondary compact" @click="cancel">분석 취소</button></div>
 </div>

 <!-- 3. 결과 -->
 <template v-if="stage==='done'&&result">
  <div class="or-card or-summary">
   <img :src="sparkle" alt="" width="72" height="72">
   <div><span class="or-eyebrow">요약 · {{finishedAt}}</span><p>{{result.summary}}</p></div>
  </div>
  <div class="or-toolbar">
   <button class="primary" :disabled="locked||applied" @click="applyToStrategy"><Check v-if="applied" :size="17"/><ClipboardCheck v-else :size="17"/>{{applied?'전략에 넣었습니다':'강점·보완점을 전략에 넣기'}}</button>
   <button class="secondary" @click="printReport"><Printer :size="17"/>인쇄·PDF 저장</button>
   <button class="text-button" @click="reset"><RotateCcw :size="16"/>새 PDF로 다시 분석</button>
  </div>
  <p v-if="applied" class="or-note">상담·전략 수립의 ‘강점’과 ‘보완점’ 칸 끝에 붙였습니다. 다듬은 뒤 저장해 주세요.</p>

  <h3 class="or-section-title">역량별 진단</h3>
  <div class="or-competencies">
   <article v-for="row in competencyRows" :key="row.key" class="or-card or-comp" :class="levelClass(row.value.level)">
    <header><div><strong>{{row.label}}</strong><small>{{row.hint}}</small></div><span class="or-level">{{row.value.level}}</span></header>
    <p>{{row.value.comment||'원문에서 판단할 근거를 찾지 못했습니다.'}}</p>
    <ul v-if="row.value.evidence.length" class="or-quotes"><li v-for="q in row.value.evidence" :key="q.text" :class="{unverified:!q.verified}">“{{q.text}}”<em v-if="!q.verified">원문 대조 필요</em></li></ul>
   </article>
  </div>

  <div class="or-two">
   <section class="or-card"><h3 class="or-list-title good">강점</h3>
    <article v-for="s in result.strengths" :key="s.title" class="or-item"><strong>{{s.title}}</strong><p>{{s.detail}}</p><ul v-if="s.evidence.length" class="or-quotes"><li v-for="q in s.evidence" :key="q.text" :class="{unverified:!q.verified}">“{{q.text}}”<em v-if="!q.verified">원문 대조 필요</em></li></ul></article>
   </section>
   <section class="or-card"><h3 class="or-list-title gap">보완점과 방법</h3>
    <article v-for="s in result.improvements" :key="s.title" class="or-item"><strong>{{s.title}}</strong><p>{{s.detail}}</p><p v-if="s.action" class="or-action"><b>방법</b>{{s.action}}</p></article>
   </section>
  </div>

  <section class="or-card"><h3 class="or-list-title">항목별 해석</h3>
   <div class="or-areas"><article v-for="s in result.areas" :key="s.name" class="or-item"><strong>{{s.name}}</strong><p>{{s.finding}}</p><ul v-if="s.evidence.length" class="or-quotes"><li v-for="q in s.evidence" :key="q.text" :class="{unverified:!q.verified}">“{{q.text}}”<em v-if="!q.verified">원문 대조 필요</em></li></ul></article></div>
  </section>

  <div class="or-two">
   <section class="or-card"><h3 class="or-list-title">활동 제안</h3><ul class="or-plain"><li v-for="s in result.suggestions" :key="s.title"><strong>{{s.title}}</strong>{{s.how}}</li></ul></section>
   <section class="or-card"><h3 class="or-list-title">상담·면접 질문</h3><ol class="or-plain"><li v-for="q in result.questions" :key="q">{{q}}</li></ol></section>
  </div>
  <section v-if="result.cautions.length" class="or-card or-caution"><img :src="thinking" alt="" width="56" height="56"><div><h3>원문과 대조할 점</h3><ul><li v-for="q in result.cautions" :key="q">{{q}}</li></ul></div></section>
  <p class="or-foot">AI 분석은 교사의 판단을 돕는 자료입니다. ‘원문 대조 필요’ 표시는 인용문이 원문에서 그대로 확인되지 않았다는 뜻입니다. 결과는 이 화면을 닫으면 사라지므로 필요하면 PDF로 저장하세요.</p>
 </template>

 <details class="or-local"><summary>교사 PC에서만 분석하려면</summary><p>학생부를 외부로 보내지 않으려면 로컬 앱(Ollama 모델 필요)을 사용합니다.</p><div class="button-row"><a class="secondary" href="/counseling/downloads/daeryun-counseling-local.zip" download><Download :size="16"/>로컬 앱 내려받기</a><a class="text-button" href="/counseling/guide.html#local-analysis" target="_blank" rel="noopener noreferrer">설치 안내</a></div></details>
</section>
</template>
