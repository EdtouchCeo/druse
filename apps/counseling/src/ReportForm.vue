<script setup lang="ts">
/*
 * 학교생활종합 보고서 — 학생 작성 화면.
 * 로그인 없이 열리고, 어떤 요청도 보내지 않는다. 쓴 내용은 이 브라우저에 임시로 두었다가 학생이 파일로 저장해 담임에게 전달한다.
 */
import {computed,reactive,ref,watch} from 'vue'
import {AREAS,LIMITS,MAX_ROWS,OUTPUTS,SELF_REPORT_EXT,SelfReportError,emptyActivity,emptyBook,emptyCourse,emptyInquiry,emptySelfReport,normalizeSelfReport,parseSelfReportFile,selfReportFileName,selfReportPrintHtml,selfReportProgress,toSelfReportFile,type SelfReport} from './lib/selfReport'
import subjects from './data/school-subjects.json'

// 교표는 사이트에 이미 있는 파일을 쓴다. 번들에 넣지 않으려고 주소를 값으로 준다.
const LOGO='/counseling/school-logo.png'
const DRAFT_KEY='dr_self_report_draft_v1'
function loadDraft():SelfReport{
 try{const raw=localStorage.getItem(DRAFT_KEY);if(raw)return normalizeSelfReport(JSON.parse(raw))}catch{/* 임시 저장을 읽지 못하면 빈 양식으로 시작한다 */}
 return emptySelfReport()
}
const report=reactive<SelfReport>(loadDraft())
const hadDraft=!!localStorage.getItem(DRAFT_KEY)
const notice=ref(hadDraft?'이 브라우저에 임시 저장된 내용을 불러왔습니다.':''),error=ref(''),confirmClear=ref(false)
const fileInput=ref<HTMLInputElement|null>(null)
let timer=0
watch(report,()=>{
 window.clearTimeout(timer)
 timer=window.setTimeout(()=>{try{localStorage.setItem(DRAFT_KEY,JSON.stringify(report))}catch{error.value='이 브라우저에 임시 저장하지 못했습니다. 파일로 저장해 두세요.'}},400)
},{deep:true})

const progress=computed(()=>selfReportProgress(report))
const doneCount=computed(()=>progress.value.filter(p=>p.done).length)
const grade=()=>report.basic.grade||1
const terms=[[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]].map(([g,s])=>({value:`${g}-${s}`,label:`${g}학년 ${s}학기`}))
const termOf=(row:{grade:number;semester:number})=>`${row.grade}-${row.semester}`
function setTerm(row:{grade:number;semester:number},value:string){const [g,s]=value.split('-').map(Number);row.grade=g||1;row.semester=s||1}
const subjectNames=subjects as string[]
const courseNames=computed(()=>[...new Set(report.courses.map(c=>c.subject.trim()).filter(Boolean))])

function addCourse(){const last=report.courses.at(-1);if(report.courses.length<MAX_ROWS.courses)report.courses.push(emptyCourse(last?.grade||grade(),last?.semester||1))}
function addInquiry(){if(report.inquiries.length<MAX_ROWS.inquiries)report.inquiries.push(emptyInquiry(grade(),1))}
function addActivity(){if(report.activities.length<MAX_ROWS.activities)report.activities.push(emptyActivity(grade()))}
function addBook(){if(report.books.length<MAX_ROWS.books)report.books.push(emptyBook())}
const remove=<T,>(list:T[],i:number)=>{list.splice(i,1)}

function download(name:string,content:string,type:string){
 const url=URL.createObjectURL(new Blob([content],{type}))
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove()
 window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function saveFile(){
 error.value=''
 download(selfReportFileName(report),toSelfReportFile(report),'application/json')
 notice.value=`파일을 저장했습니다. 내려받은 ${SELF_REPORT_EXT} 파일을 담임 선생님께 전달하세요.`
}
async function openFile(event:Event){
 const input=event.target as HTMLInputElement,file=input.files?.[0];input.value=''
 if(!file)return
 error.value='';notice.value=''
 try{
  if(file.size>2*1024*1024)throw new SelfReportError('파일이 너무 큽니다. 이 양식에서 저장한 파일을 골라 주세요.')
  Object.assign(report,parseSelfReportFile(await file.text()))
  notice.value='파일을 불러왔습니다. 이어서 쓸 수 있습니다.'
 }catch(e){error.value=e instanceof SelfReportError?e.message:'파일을 읽지 못했습니다.'}
}
function printReport(){
 const w=window.open('','_blank')
 if(!w){error.value='팝업이 막혀 인쇄 창을 열지 못했습니다. 팝업을 허용해 주세요.';return}
 w.document.open();w.document.write(selfReportPrintHtml(report));w.document.close()
 w.focus();window.setTimeout(()=>w.print(),300)
}
function clearAll(){
 Object.assign(report,emptySelfReport());window.clearTimeout(timer)
 try{localStorage.removeItem(DRAFT_KEY)}catch{/* 지울 것이 없다 */}
 window.setTimeout(()=>{try{localStorage.removeItem(DRAFT_KEY)}catch{/* 지울 것이 없다 */}},500)
 confirmClear.value=false;notice.value='이 브라우저에 있던 내용을 모두 지웠습니다.';error.value=''
}
const go=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'})
</script>

<template>
<header class="sf-head"><div class="sf-inner">
 <img :src="LOGO" alt="대륜고등학교 교표" width="66" height="44">
 <div><h1>학교생활종합 보고서</h1><p>내가 배운 것과 한 일을 직접 적어 담임 선생님께 보냅니다.</p></div>
</div></header>

<main class="sf-main">
 <section class="sf-card sf-intro" aria-label="쓰는 방법">
  <ol>
   <li><b>쓴다</b> 아래 여덟 영역을 아는 만큼 적습니다. 한 번에 다 쓰지 않아도 됩니다.</li>
   <li><b>저장한다</b> ‘선생님께 보낼 파일 저장’을 눌러 파일을 내려받습니다.</li>
   <li><b>보낸다</b> 내려받은 파일을 담임 선생님이 알려 준 방법으로 전달합니다.</li>
  </ol>
  <p class="sf-privacy">쓴 내용은 인터넷으로 보내지지 않고 이 기기에만 임시로 남습니다. 학교나 다른 사람과 함께 쓰는 컴퓨터에서는 파일을 저장한 뒤 맨 아래 ‘이 기기에서 지우기’를 눌러 주세요. 성적은 적지 않습니다.</p>
  <ul class="sf-progress" :aria-label="`여덟 영역 가운데 ${doneCount}개를 적었습니다`">
   <li v-for="(p,i) in progress" :key="p.id" :class="{done:p.done}"><button type="button" @click="go('sf-'+p.id)"><span>{{p.done?'✓':i+1}}</span>{{p.title}}</button></li>
  </ul>
 </section>

 <p v-if="error" class="sf-alert" role="alert">{{error}}</p>
 <p v-if="notice" class="sf-notice" role="status">{{notice}}</p>

 <section id="sf-basic" class="sf-card"><h2><span>1</span>기본 정보</h2>
  <div class="sf-row four">
   <label>학년<select v-model.number="report.basic.grade"><option :value="null">고르기</option><option :value="1">1학년</option><option :value="2">2학년</option><option :value="3">3학년</option></select></label>
   <label>반<input v-model.trim="report.basic.classNo" inputmode="numeric" maxlength="2" autocomplete="off"></label>
   <label>번호<input v-model.trim="report.basic.number" inputmode="numeric" maxlength="2" autocomplete="off"></label>
   <label>이름<input v-model.trim="report.basic.name" maxlength="20" autocomplete="off"></label>
  </div>
  <div class="sf-row two">
   <label>관심 진로·전공 1<input v-model="report.basic.major1" :maxlength="LIMITS.short" placeholder="아직 못 정했으면 ‘탐색 중’"></label>
   <label>관심 진로·전공 2 <small>없으면 비워 둡니다</small><input v-model="report.basic.major2" :maxlength="LIMITS.short"></label>
  </div>
  <label>그 진로에 관심을 갖게 된 계기<textarea v-model="report.basic.motive" rows="3" :maxlength="LIMITS.motive" placeholder="언제, 무엇을 보거나 하다가 관심이 생겼는지 적습니다."></textarea><small class="sf-count">{{report.basic.motive.length}} / {{LIMITS.motive}}</small></label>
 </section>

 <section id="sf-courses" class="sf-card"><h2><span>2</span>이수 과목</h2>
  <p class="sf-help">지금까지 들은 과목을 학기마다 한 줄씩 적습니다. 과목 이름을 몇 글자 치면 학교 과목이 뜹니다. 특히 힘을 쏟은 과목에는 표시합니다.</p>
  <datalist id="sf-subjects"><option v-for="s in subjectNames" :key="s" :value="s"/></datalist>
  <div v-for="(c,i) in report.courses" :key="i" class="sf-line course">
   <label>학기<select :value="termOf(c)" @change="setTerm(c,($event.target as HTMLSelectElement).value)"><option v-for="t in terms" :key="t.value" :value="t.value">{{t.label}}</option></select></label>
   <label>교과<input v-model.trim="c.area" maxlength="20" placeholder="예: 수학"></label>
   <label>과목<input v-model.trim="c.subject" maxlength="30" list="sf-subjects" placeholder="예: 대수"></label>
   <label>학점<input v-model.trim="c.credits" inputmode="numeric" maxlength="2"></label>
   <label class="sf-check"><input v-model="c.focus" type="checkbox">힘을 쏟음</label>
   <button type="button" class="sf-remove" :aria-label="`이수 과목 ${i+1}번째 줄 지우기`" @click="remove(report.courses,i)">지우기</button>
  </div>
  <button type="button" class="sf-add" :disabled="report.courses.length>=MAX_ROWS.courses" @click="addCourse">+ 과목 추가</button>
  <label>다음 학기·다음 학년에 들을 계획인 과목<textarea v-model="report.coursePlan" rows="2" :maxlength="LIMITS.coursePlan"></textarea><small class="sf-count">{{report.coursePlan.length}} / {{LIMITS.coursePlan}}</small></label>
  <label>듣고 싶었지만 열리지 않았거나 고르지 못한 과목과 이유<textarea v-model="report.courseMissed" rows="2" :maxlength="LIMITS.coursePlan"></textarea><small class="sf-count">{{report.courseMissed.length}} / {{LIMITS.coursePlan}}</small></label>
 </section>

 <section id="sf-inquiries" class="sf-card"><h2><span>3</span>과목별 탐구</h2>
  <p class="sf-help">수업에서 한 탐구·발표·수행평가를 과목마다 한두 건씩 적습니다. 잘 쓴 문장보다 <b>실제로 한 일을 한 순서대로</b> 적는 것이 좋습니다. 숫자나 결론은 그대로 적습니다.</p>
  <datalist id="sf-mine"><option v-for="s in courseNames" :key="s" :value="s"/></datalist>
  <article v-for="(q,i) in report.inquiries" :key="i" class="sf-item">
   <header><h3>탐구 {{i+1}}</h3><button type="button" class="sf-remove" :aria-label="`탐구 ${i+1} 지우기`" @click="remove(report.inquiries,i)">지우기</button></header>
   <div class="sf-row three">
    <label>학기<select :value="termOf(q)" @change="setTerm(q,($event.target as HTMLSelectElement).value)"><option v-for="t in terms" :key="t.value" :value="t.value">{{t.label}}</option></select></label>
    <label>과목<input v-model.trim="q.subject" maxlength="30" list="sf-mine"></label>
    <label>남긴 결과물<select v-model="q.output"><option value="">고르기</option><option v-for="o in OUTPUTS" :key="o" :value="o">{{o}}</option></select></label>
   </div>
   <label>탐구 주제<input v-model="q.topic" :maxlength="LIMITS.title" placeholder="무엇을 알아보려 했는지"></label>
   <label>시작한 계기와 질문<textarea v-model="q.motive" rows="2" :maxlength="LIMITS.inquiryMotive" placeholder="수업의 어느 대목에서 무엇이 궁금했는지"></textarea><small class="sf-count">{{q.motive.length}} / {{LIMITS.inquiryMotive}}</small></label>
   <label>한 일<textarea v-model="q.did" rows="5" :maxlength="LIMITS.inquiryDid" placeholder="찾은 자료, 실험·조사 방법, 내가 맡은 일을 한 순서대로"></textarea><small class="sf-count">{{q.did.length}} / {{LIMITS.inquiryDid}}</small></label>
   <label>결과와 알게 된 것<textarea v-model="q.result" rows="3" :maxlength="LIMITS.inquiryResult"></textarea><small class="sf-count">{{q.result.length}} / {{LIMITS.inquiryResult}}</small></label>
   <label>예상과 달랐던 점, 고친 점 <small>없으면 비워 둡니다</small><textarea v-model="q.revised" rows="2" :maxlength="LIMITS.inquiryRevised"></textarea><small class="sf-count">{{q.revised.length}} / {{LIMITS.inquiryRevised}}</small></label>
   <label>다음에 이어 가고 싶은 것<textarea v-model="q.next" rows="2" :maxlength="LIMITS.inquiryNext"></textarea><small class="sf-count">{{q.next.length}} / {{LIMITS.inquiryNext}}</small></label>
  </article>
  <button type="button" class="sf-add" :disabled="report.inquiries.length>=MAX_ROWS.inquiries" @click="addInquiry">+ 탐구 추가</button>
 </section>

 <section id="sf-activities" class="sf-card"><h2><span>4</span>창의적 체험활동</h2>
  <p class="sf-help">자율·자치, 동아리, 진로, 봉사 활동을 건마다 적습니다.</p>
  <article v-for="(a,i) in report.activities" :key="i" class="sf-item">
   <header><h3>활동 {{i+1}}</h3><button type="button" class="sf-remove" :aria-label="`활동 ${i+1} 지우기`" @click="remove(report.activities,i)">지우기</button></header>
   <div class="sf-row three">
    <label>영역<select v-model="a.area"><option v-for="x in AREAS" :key="x" :value="x">{{x}}</option></select></label>
    <label>학년<select v-model.number="a.grade"><option :value="1">1학년</option><option :value="2">2학년</option><option :value="3">3학년</option></select></label>
    <label>기간 또는 시간<input v-model="a.period" :maxlength="LIMITS.short" placeholder="예: 3월~11월, 17시간"></label>
   </div>
   <div class="sf-row two">
    <label>활동 이름<input v-model="a.name" :maxlength="LIMITS.title" placeholder="예: 공학 동아리"></label>
    <label>맡은 역할<input v-model="a.role" :maxlength="LIMITS.short" placeholder="예: 부장, 발표 담당"></label>
   </div>
   <label>한 일<textarea v-model="a.did" rows="4" :maxlength="LIMITS.activityDid"></textarea><small class="sf-count">{{a.did.length}} / {{LIMITS.activityDid}}</small></label>
   <label>배운 점, 달라진 점<textarea v-model="a.learned" rows="3" :maxlength="LIMITS.activityLearned"></textarea><small class="sf-count">{{a.learned.length}} / {{LIMITS.activityLearned}}</small></label>
  </article>
  <button type="button" class="sf-add" :disabled="report.activities.length>=MAX_ROWS.activities" @click="addActivity">+ 활동 추가</button>
 </section>

 <section id="sf-books" class="sf-card"><h2><span>5</span>독서</h2>
  <article v-for="(b,i) in report.books" :key="i" class="sf-item">
   <header><h3>책 {{i+1}}</h3><button type="button" class="sf-remove" :aria-label="`책 ${i+1} 지우기`" @click="remove(report.books,i)">지우기</button></header>
   <div class="sf-row two">
    <label>책 이름(지은이)<input v-model="b.title" :maxlength="LIMITS.title"></label>
    <label>관련 과목<input v-model.trim="b.subject" maxlength="30" list="sf-mine"></label>
   </div>
   <label>읽게 된 까닭과 남은 생각<textarea v-model="b.note" rows="2" :maxlength="LIMITS.bookNote"></textarea><small class="sf-count">{{b.note.length}} / {{LIMITS.bookNote}}</small></label>
  </article>
  <button type="button" class="sf-add" :disabled="report.books.length>=MAX_ROWS.books" @click="addBook">+ 책 추가</button>
 </section>

 <section id="sf-community" class="sf-card"><h2><span>6</span>학교생활과 공동체</h2>
  <label>학급·학교에서 맡은 일과 실제로 한 일<textarea v-model="report.community.roles" rows="3" :maxlength="LIMITS.community"></textarea><small class="sf-count">{{report.community.roles.length}} / {{LIMITS.community}}</small></label>
  <label>친구를 돕거나 의견이 갈릴 때 조정한 일<textarea v-model="report.community.helping" rows="3" :maxlength="LIMITS.community"></textarea><small class="sf-count">{{report.community.helping.length}} / {{LIMITS.community}}</small></label>
 </section>

 <section id="sf-reflection" class="sf-card"><h2><span>7</span>스스로 돌아보기</h2>
  <fieldset><legend>내가 잘하는 것 세 가지와 그렇게 보는 까닭</legend>
   <input v-for="n in 3" :key="'s'+n" v-model="report.reflection.strengths[n-1]" :maxlength="LIMITS.point" :aria-label="`잘하는 것 ${n}`" :placeholder="`${n}.`">
  </fieldset>
  <fieldset><legend>더 채우고 싶은 것 세 가지</legend>
   <input v-for="n in 3" :key="'g'+n" v-model="report.reflection.gaps[n-1]" :maxlength="LIMITS.point" :aria-label="`더 채우고 싶은 것 ${n}`" :placeholder="`${n}.`">
  </fieldset>
  <label>평소 공부하는 방법, 가장 어려운 과목과 그 까닭<textarea v-model="report.reflection.habits" rows="3" :maxlength="LIMITS.habits"></textarea><small class="sf-count">{{report.reflection.habits.length}} / {{LIMITS.habits}}</small></label>
 </section>

 <section id="sf-plan" class="sf-card"><h2><span>8</span>앞으로의 계획과 요청</h2>
  <label>남은 학기에 하고 싶은 일<textarea v-model="report.plan.todo" rows="3" :maxlength="LIMITS.plan"></textarea><small class="sf-count">{{report.plan.todo.length}} / {{LIMITS.plan}}</small></label>
  <label>선생님께 묻고 싶은 것, 도움이 필요한 것<textarea v-model="report.plan.ask" rows="3" :maxlength="LIMITS.plan"></textarea><small class="sf-count">{{report.plan.ask.length}} / {{LIMITS.plan}}</small></label>
 </section>

 <section class="sf-card sf-finish" aria-label="저장과 인쇄">
  <p><b>여덟 영역 가운데 {{doneCount}}개를 적었습니다.</b> 덜 쓴 영역이 있어도 저장할 수 있습니다. 나중에 저장한 파일을 불러와 이어서 쓰면 됩니다.</p>
  <div class="sf-actions">
   <button type="button" class="sf-primary" @click="saveFile">선생님께 보낼 파일 저장</button>
   <button type="button" class="sf-secondary" @click="fileInput?.click()">저장한 파일 불러오기</button>
   <button type="button" class="sf-secondary" @click="printReport">인쇄</button>
   <input ref="fileInput" type="file" :accept="SELF_REPORT_EXT+',application/json'" class="sf-hidden" aria-label="저장한 학교생활종합 보고서 파일" @change="openFile">
  </div>
  <div class="sf-clear">
   <button v-if="!confirmClear" type="button" class="sf-text" @click="confirmClear=true">이 기기에서 지우기</button>
   <template v-else><span>이 기기에 있는 내용을 모두 지웁니다. 파일로 저장했는지 확인하세요.</span><button type="button" class="sf-danger" @click="clearAll">모두 지우기</button><button type="button" class="sf-text" @click="confirmClear=false">취소</button></template>
  </div>
 </section>
</main>
<footer class="sf-foot">대륜고등학교 학종 전략실 · 학교생활종합 보고서</footer>
</template>
