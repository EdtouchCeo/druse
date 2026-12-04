/*
 * 대륜고 학생 성장 전략 보고서(학생부 분석 종합 보고서).
 * 화면과 인쇄물이 같은 순서·같은 내용이 되도록 한 곳에서 만든다. 화면은 절을 하나씩 보여 주고, 인쇄물은 모두 이어 붙인다.
 * 이 파일은 문자열만 만든다. 네트워크 요청을 하지 않는다.
 */
import {BEHAVIORS,COMPETENCIES,ELEMENTS,elementOf,isAwardArea,type ElementFinding,type Level,type Quote,type RecordReport} from './recordAnalysis'
import {ADMISSION_REVIEWED_ON,ADMISSION_YEAR,TIER_LABEL,UNIVERSITIES,fieldLabel,routeOf,universityOf,type AdmissionPick,type Tier} from './admissionAdvice'

export interface ReportSubject {studentNumber:string;studentName:string;grade:number;targetMajor:string;createdAt:string;report:RecordReport}
export interface ReportOptions {showIdentity:boolean}
export interface ReportSection {id:string;title:string;html:string}

const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!)
/** 판정 표시. 색 없이도 구분되도록 기호와 글자를 함께 쓴다. */
export const LEVEL_MARK:Record<Level,string>={'두드러짐':'●','양호':'◐','보완 필요':'○','근거 부족':'–'}
const LEVEL_CLASS:Record<Level,string>={'두드러짐':'strong','양호':'good','보완 필요':'gap','근거 부족':'none'}
const badge=(level:Level)=>`<span class="rr-level ${LEVEL_CLASS[level]}"><i aria-hidden="true">${LEVEL_MARK[level]}</i>${level}</span>`
const where=(q:Quote)=>q.verified?(q.page?`${q.page}쪽${q.section?' · '+esc(q.section):''}`:'원문 확인됨'):'원문 대조 필요'
/**
 * 내보내는 보고서(인쇄·PDF·파일)를 만드는 동안 true. 보고서에는 작성 도구의 흔적을 남기지 않는다:
 * 원문에서 확인되지 않은 인용문과 '원문 대조' 절, 만들지 못한 절은 싣지 않는다. 화면에서는 교사가 대조할 수 있게 모두 보여 준다.
 */
let forDocument=false
const quoteList=(all:Quote[])=>{const quotes=forDocument?all.filter(q=>q.verified):all;return quotes.length?`<ul class="rr-quotes">${quotes.map(q=>`<li class="${q.verified?'':'unverified'}"><q>${esc(q.text)}</q><span>${where(q)}</span></li>`).join('')}</ul>`:''}
const gradeText=(g:number|null)=>g?`${g}학년`:'–'
const firstSentence=(s:string)=>{const m=/^.*?[.!?](?=\s|$)/.exec(s.trim());const t=(m?m[0]:s).trim();return t.length>90?t.slice(0,88)+'…':t}
const empty=(text:string)=>`<p class="rr-empty">${text}</p>`
const dateText=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'':`${d.getFullYear()}. ${d.getMonth()+1}. ${d.getDate()}.`}

export function strengthsOf(r:RecordReport):ElementFinding[]{return r.elements.filter(e=>e.level==='두드러짐').sort((a,b)=>b.evidence.filter(q=>q.verified).length-a.evidence.filter(q=>q.verified).length).slice(0,3)}
export function gapsOf(r:RecordReport):ElementFinding[]{return r.elements.filter(e=>e.level==='보완 필요').slice(0,3)}
/** 원문과 대조해야 하는 인용문을 모은다. */
export function unverifiedQuotes(r:RecordReport):{from:string;text:string}[]{
 return [
  ...r.elements.flatMap(e=>e.evidence.filter(q=>!q.verified).map(q=>({from:elementOf(e.id).label,text:q.text}))),
  ...r.subjects.flatMap(s=>s.evidence.filter(q=>!q.verified).map(q=>({from:`${s.grade?s.grade+'학년 ':''}${s.subject}`,text:q.text}))),
  ...r.activities.filter(a=>!isAwardArea(a.area)).flatMap(s=>s.evidence.filter(q=>!q.verified).map(q=>({from:`${s.grade?s.grade+'학년 ':''}${s.area}`,text:q.text}))),
 ]
}

const KIND_LABEL={gap:'보완',check:'확인',thin:'확인',strength:'강점'} as const
const plainTitle=(title:string)=>title.replace(/ (보완|확인|이어 가기)$/,'')

function summarySection(r:RecordReport):string{
 const strengths=strengthsOf(r),gaps=gapsOf(r)
 const names=(list:ElementFinding[],none:string)=>list.length?list.map(e=>`<span class="rr-name">${elementOf(e.id).label}</span>`).join(''):`<span class="rr-muted">${none}</span>`
 return `
 ${r.summary?`<p class="rr-lead">${esc(r.summary)}</p>`:''}
 <div class="rr-scroll"><table class="rr-table rr-matrix">
  <thead><tr><th scope="col">역량</th><th scope="col">평가 요소</th><th scope="col">살펴본 결과</th><th scope="col">기록에서 확인되는 점</th></tr></thead>
  <tbody>${COMPETENCIES.map(c=>{
   const list=r.elements.filter(e=>elementOf(e.id).competency===c.id)
   return list.map((e,i)=>`<tr>${i===0?`<th scope="rowgroup" rowspan="${list.length}" class="rr-comp">${c.label}<br>${badge(r.competencies[c.id])}</th>`:''}<th scope="row">${elementOf(e.id).label}</th><td class="rr-nowrap">${badge(e.level)}</td><td>${esc(firstSentence(e.comments[0]?.text||''))||'<span class="rr-muted">학생부만으로는 판단하기 어렵습니다.</span>'}</td></tr>`).join('')
  }).join('')}</tbody>
 </table></div>
 <p class="rr-legend">${(Object.keys(LEVEL_MARK) as Level[]).map(l=>badge(l)).join(' ')} <span>‘근거 부족’은 약점이 아닙니다. 학생부만으로는 판단하기 어렵다는 뜻입니다.</span></p>
 <dl class="rr-keys"><div><dt>강점</dt><dd>${names(strengths,'뚜렷하게 두드러진 요소는 아직 없습니다.')}</dd></div><div><dt>보완할 점</dt><dd>${names(gaps,'기록에서 부족하다고 볼 만한 요소는 없습니다.')}</dd></div></dl>
 ${r.priorities.length?`<div class="rr-scroll"><table class="rr-table rr-first">
  <thead><tr><th scope="col" colspan="2">상담에서 먼저 다룰 것</th><th scope="col">학생에게 물을 질문</th></tr></thead>
  <tbody>${r.priorities.map((p,i)=>`<tr><td class="rr-dot">${i+1}</td><th scope="row"><span class="rr-kind ${p.kind}">${KIND_LABEL[p.kind]}</span>${esc(plainTitle(p.title))}</th><td>${esc(p.question)}</td></tr>`).join('')}</tbody>
 </table></div>`:''}`
}

function elementsSection(r:RecordReport):string{
 return COMPETENCIES.map(c=>`<section class="rr-competency"><h3 class="rr-comp-title">${c.label} ${badge(r.competencies[c.id])}<small>${c.hint}</small></h3>${
  r.elements.filter(e=>elementOf(e.id).competency===c.id).map(e=>{
   const def=elementOf(e.id)
   const questions=e.questions.length?e.questions:[def.ask]
   return `<article class="rr-element"><h4>${def.label} ${badge(e.level)}</h4>${
    e.comments.length?e.comments.map(m=>`<p>${forDocument?'':`<span class="rr-source">${esc(m.source.replace(/\s*\(\d+\/\d+\)$/,''))}</span>`}${esc(m.text)}</p>`).join(''):empty('학생부만으로는 판단하기 어렵습니다. 아래 질문으로 학생에게 직접 물어봅니다.')
   }${quoteList(e.evidence)}<p class="rr-ask">상담 질문: ${questions.map(esc).join(' / ')}</p></article>`
  }).join('')
 }</section>`).join('')
}

function flowSection(r:RecordReport):string{
 const flows=r.flows.length?`<div class="rr-flow">${r.flows.map(f=>`<article class="rr-box"><h3>${f.grade}학년</h3><p>${esc(f.focus)}</p>${f.change?`<p class="rr-change"><b>달라진 점</b>${esc(f.change)}</p>`:''}</article>`).join('')}</div>`:empty('학년별로 나누어 볼 만한 기록이 아직 없습니다.')
 const threads=r.threads.length?`<h3 class="rr-sub">여러 과목·활동에 걸쳐 이어진 주제</h3>${r.threads.map(t=>`<article class="rr-thread"><h4>${esc(t.theme)}</h4><ol>${t.steps.map(s=>`<li><span>${gradeText(s.grade)}${s.where?' · '+esc(s.where):''}</span>${esc(s.what)}</li>`).join('')}</ol></article>`).join('')}`:''
 return flows+threads
}

function subjectsSection(r:RecordReport):string{
 if(!r.subjects.length)return empty('세부능력 및 특기사항이 적힌 과목이 없습니다.')
 const counts=BEHAVIORS.map(b=>r.subjects.filter(s=>s.behaviors.includes(b)).length)
 return `<p class="rr-note">세부능력 및 특기사항에 학생의 행동이 드러난 칸에 ●를 표시했습니다. 빈칸은 기록에 드러나지 않았다는 뜻이지, 하지 않았다는 뜻이 아닙니다.</p>
 <p class="rr-swipe">표를 옆으로 밀면 행동 칸이 보입니다.</p>
 <div class="rr-scroll"><table class="rr-table rr-subjects">
  <colgroup><col class="rr-c-grade"><col class="rr-c-subject"><col>${BEHAVIORS.map(()=>'<col class="rr-c-beh">').join('')}</colgroup>
  <thead><tr><th scope="col">학년</th><th scope="col">과목</th><th scope="col">주제와 배움</th>${BEHAVIORS.map(b=>`<th scope="col" class="rr-beh">${b.replace(/[ ·]/,m=>(m==='·'?'·':'')+'<br>')}</th>`).join('')}</tr></thead>
  <tbody>${r.subjects.map(s=>`<tr><td class="rr-nowrap">${gradeText(s.grade)}</td><th scope="row">${esc(s.subject)}${s.thin?'<span class="rr-thin">활동 내용 적음</span>':''}</th><td>${s.topic?`<b>${esc(s.topic)}</b> `:''}${esc(s.summary)}</td>${BEHAVIORS.map(b=>`<td class="rr-dot">${s.behaviors.includes(b)?'●':''}</td>`).join('')}</tr>`).join('')}</tbody>
  <tfoot><tr><th scope="row" colspan="3">행동이 드러난 과목 수 (전체 ${r.subjects.length}과목)</th>${counts.map(n=>`<td class="rr-dot">${n}</td>`).join('')}</tr></tfoot>
 </table></div>`
}

function activitiesSection(r:RecordReport):string{
 const activities=r.activities.filter(a=>!isAwardArea(a.area))
 if(!activities.length)return empty('비교과 활동 기록이 없습니다.')
 return `<div class="rr-scroll"><table class="rr-table rr-activities">
  <thead><tr><th scope="col">학년</th><th scope="col">항목</th><th scope="col">주제·역할</th><th scope="col">기록에서 확인되는 점</th></tr></thead>
  <tbody>${activities.map(a=>`<tr><td class="rr-nowrap">${gradeText(a.grade)}</td><th scope="row">${esc(a.area)}</th><td>${esc(a.topic)}${a.role?`<br><span class="rr-muted">역할: ${esc(a.role)}</span>`:''}</td><td>${esc(a.summary)}${quoteList(a.evidence.slice(0,2))}</td></tr>`).join('')}</tbody>
 </table></div>`
}

function coursesSection(r:RecordReport,major:string):string{
 if(!r.courses.length)return empty('이수 과목 기록이 없습니다.')
 const grades=[1,2,3,null] as (number|null)[]
 return `<div class="rr-scroll"><table class="rr-table rr-courses">
  <thead><tr><th scope="col">학년</th><th scope="col">학생부에 나온 과목</th></tr></thead>
  <tbody>${grades.map(g=>{const list=r.courses.filter(c=>c.grade===g);return list.length?`<tr><th scope="row" class="rr-nowrap">${g?g+'학년':'학년 미상'}</th><td>${list.map(c=>esc(c.subject)).join(', ')}</td></tr>`:''}).join('')}</tbody>
 </table></div>
 <div class="rr-box rr-check"><h3>권장과목과 견주기</h3><ul class="rr-checklist">
  <li>희망 전공${major?`(${esc(major)})`:''}의 대학별 권장과목을 사용 설명서 ‘진학 정보’의 대학 발표 자료에서 확인합니다.</li>
  <li>권장과목 가운데 위 표에 없는 과목을 적습니다: <span class="rr-line"></span></li>
  <li>학교에 개설되지 않아 듣지 못한 과목인지, 다음 학기에 고를 수 있는지 확인합니다.</li>
 </ul><p class="rr-muted">이 표는 학생부에 적힌 과목을 그대로 옮긴 것입니다. 대학별 권장과목을 채웠는지는 위 순서로 따로 확인합니다.</p></div>`
}

const lines=(items:string[])=>items.map(esc).join('<br>')
/** '컴퓨터 · 수학 핵심과목…'처럼 학문분야가 앞에 붙은 줄은 그 분야를 추천할 때에만 싣는다. */
const coursesFor=(courses:string[],field:string)=>courses.filter(line=>{const m=/^([가-힣A-Za-z]{2,8}) · /.exec(line);return !m||field.includes(m[1]!)})
function pickCard(p:AdmissionPick):string{
 const u=universityOf(p.university)!,route=routeOf(p.university,p.route)!
 const rows:[string,string][]=[
  ['전형 방법',lines(route.selection)],['수능최저',lines(route.csat)],['면접',lines(route.interview)],['지원자격',esc(route.eligibility)],
  ['모집단위',lines(route.groups.filter(g=>!/해당 (전형 )?모집단위$/.test(g)))],['과목 안내',lines(coursesFor(u.courses,fieldLabel(p.field)))],
 ]
 const notes:[string,string][]=[['기록과 맞는 점',p.fit],['준비할 일',p.prepare],['확인할 요건',p.check]]
 return `<article class="rr-box rr-pick"><h4>${esc(u.name)}<span class="rr-tag">${esc(route.type)} · ${esc(route.name)}</span></h4>
  <p class="rr-field"><b>학과·분야</b>${esc(fieldLabel(p.field))}${p.unit?` · ${esc(p.unit)}`:''}</p>
  <dl class="rr-pickdl">${notes.filter(n=>n[1]).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
  <div class="rr-scroll"><table class="rr-table rr-route"><tbody>${rows.filter(row=>row[1]).map(([k,v])=>`<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>
  <p class="rr-muted">출처: ${ADMISSION_YEAR}학년도 ${esc(u.name)} 대학입학전형 시행계획. 원문은 사용 설명서 ‘진학 정보’의 대학 발표 자료에서 볼 수 있습니다.</p></article>`
}
function admissionsSection(r:RecordReport):string{
 const scope=`<p class="rr-note">${ADMISSION_YEAR}학년도 대학입학전형 시행계획을 기준으로, ${UNIVERSITIES.length}개 대학의 수시 학생부 위주 일반 전형 가운데 이 학생의 기록과 잘 맞는 대학·전형·분야를 골랐습니다. 표에 적은 전형 방법·수능최저·면접·지원자격은 시행계획에 실린 내용입니다(${ADMISSION_REVIEWED_ON} 확인).</p>`
 const a=r.admissions
 if(!a){
  const failed=r.parts.find(p=>p.id==='admissions'&&p.state==='failed')
  return scope+empty(failed?'진학 정보를 만들지 못했습니다. ‘이 부분만 다시 분석’으로 다시 시도합니다.':'이 결과는 진학 정보가 추가되기 전에 분석한 것입니다. 학생부 PDF를 다시 분석하면 진학 정보를 볼 수 있습니다.')
 }
 const picks=a.picks.filter(p=>routeOf(p.university,p.route))
 const tier=(t:Tier,none:string)=>{const list=picks.filter(p=>p.tier===t);return `<h3 class="rr-sub rr-tier">${TIER_LABEL[t]}</h3>${list.length?list.map(pickCard).join(''):empty(none)}`}
 return `${scope}
 ${a.interest?`<p class="rr-lead"><b>기록에서 읽히는 관심 분야</b> ${esc(a.interest)}</p>`:''}
 ${picks.length?tier('now','지금 기록만으로 고른 곳은 없습니다.')+tier('effort','보완을 전제로 고른 곳은 없습니다.'):empty('기록과 맞는 대학·전형을 고르지 못했습니다. 학생 정보에 관심 전공을 입력한 뒤 다시 분석해 보세요.')}
 <div class="rr-box rr-check"><h3>읽을 때 유의할 점</h3><ul class="rr-checklist">
  <li>합격 가능성을 뜻하지 않습니다. 성적 합격선은 넣지 않았고, 전형 요건과 기록이 얼마나 맞는지만 살폈습니다. ${ADMISSION_YEAR}학년도는 내신 5등급제가 처음 적용되는 해여서 견줄 합격선이 아직 없습니다.</li>
  <li>앞의 묶음은 관심 분야와 맞는 과목 이수와 탐구 기록이 이미 있는 경우이고, 뒤의 묶음은 남은 학기에 과목·기록·준비를 더 채워야 하는 경우입니다.</li>
  <li>살펴본 대학은 ${UNIVERSITIES.map(u=>esc(u.name)).join(', ')}입니다. 그 밖의 대학, 농어촌·기회균형처럼 지원자격이 따로 있는 전형, 논술·실기·정시는 다루지 않았습니다.</li>
  <li>모집단위가 실제로 열리는지, 모집인원과 학교장 추천 인원, 최종 요건은 대학이 발표하는 수시 모집요강에서 확인합니다. 시행계획의 내용은 모집요강에서 달라질 수 있습니다.</li>
  ${a.cautions.map(c=>`<li>${esc(c)}</li>`).join('')}
 </ul></div>`
}

function planSection(r:RecordReport):string{
 if(!r.suggestions.length)return empty('남은 학기 제안이 없습니다.')
 return `<ul class="rr-plan">${r.suggestions.map(s=>`<li><b>${esc(s.title)}</b>${s.element?`<span class="rr-tag">${elementOf(s.element).label}</span>`:''}<p>${esc(s.how)}</p></li>`).join('')}</ul>`
}

function questionsSection(r:RecordReport):string{
 const seen=new Set<string>()
 const rows:{topic:string;question:string}[]=[]
 const add=(topic:string,question:string)=>{const q=question.trim();if(q&&!seen.has(q)){seen.add(q);rows.push({topic,question:q})}}
 for(const p of r.priorities)add(plainTitle(p.title),p.question)
 for(const e of r.elements)for(const q of (e.questions.length?e.questions:[elementOf(e.id).ask]).slice(0,1))add(elementOf(e.id).label,q)
 return `<p class="rr-note">상담에서 먼저 다룰 것부터 차례로 실었습니다. 학생의 답은 오른쪽 칸에 적습니다.</p>
 <div class="rr-scroll"><table class="rr-table rr-questions">
  <thead><tr><th scope="col">번호</th><th scope="col">질문</th><th scope="col">학생의 답·메모</th></tr></thead>
  <tbody>${rows.map((q,i)=>`<tr><td class="rr-dot">${i+1}</td><td><span class="rr-source rr-block">${esc(q.topic)}</span>${esc(q.question)}</td><td class="rr-memo"></td></tr>`).join('')}</tbody>
 </table></div>`
}

function verifySection(r:RecordReport):string{
 const quotes=unverifiedQuotes(r),failed=r.parts.filter(p=>p.state==='failed')
 return `<p class="rr-note">아래 항목은 학생부 원문과 대조한 뒤 사용합니다. 이 탭은 화면에서만 보이며, 인쇄하거나 저장하는 보고서에는 들어가지 않습니다.</p>
 ${failed.length?`<div class="rr-box rr-warn"><h3>정리하지 못한 부분</h3><ul class="rr-checklist">${failed.map(p=>`<li>${esc(p.label)}: ${esc(p.message)}</li>`).join('')}</ul></div>`:''}
 <h3 class="rr-sub">원문에서 그대로 확인되지 않은 인용문 ${quotes.length}개</h3>
 ${quotes.length?`<ul class="rr-checklist rr-boxes">${quotes.map(q=>`<li><span class="rr-source">${esc(q.from)}</span>“${esc(q.text)}”</li>`).join('')}</ul>`:empty('모든 인용문이 원문에서 그대로 확인되었습니다.')}
 <h3 class="rr-sub">확인할 점</h3>
 ${r.cautions.length?`<ul class="rr-checklist rr-boxes">${r.cautions.map(c=>`<li>${esc(c)}</li>`).join('')}</ul>`:empty('따로 확인할 점이 없습니다.')}
 <p class="rr-muted">정리 범위: ${r.parts.map(p=>`${esc(p.label)} ${p.state==='done'?'완료':'실패'}`).join(' · ')}. 인적·학적사항, 수상경력, 학교폭력 조치상황 항목은 다루지 않았습니다.</p>`
}

/** 화면에만 두는 절. 내보내는 보고서에는 싣지 않는다. */
const SCREEN_ONLY=new Set(['verify'])
/**
 * 보고서의 절. 화면 탭과 인쇄물이 이 순서를 함께 쓴다.
 * target이 'document'이면 내보내는 보고서용이다: 원문 대조 절과 확인되지 않은 인용문, 내용이 없는 진학 정보를 뺀다.
 */
export function reportSections(s:ReportSubject,target:'screen'|'document'='screen'):ReportSection[]{
 const r=s.report
 forDocument=target==='document'
 try{
  const all=buildSections(s,r)
  if(!forDocument)return all
  const hasPicks=!!r.admissions?.picks.some(p=>routeOf(p.university,p.route))
  return all.filter(sec=>!SCREEN_ONLY.has(sec.id)&&(sec.id!=='admissions'||hasPicks))
 }finally{forDocument=false}
}
function buildSections(s:ReportSubject,r:RecordReport):ReportSection[]{
 return [
  {id:'summary',title:'한 장 요약',html:summarySection(r)},
  {id:'elements',title:'역량별 상세',html:elementsSection(r)},
  {id:'flow',title:'학년별 흐름',html:flowSection(r)},
  {id:'subjects',title:'과목별 세특',html:subjectsSection(r)},
  {id:'activities',title:'비교과 활동',html:activitiesSection(r)},
  {id:'courses',title:'이수 과목',html:coursesSection(r,s.targetMajor)},
  {id:'admissions',title:'진학 정보',html:admissionsSection(r)},
  {id:'plan',title:'남은 학기 제안',html:planSection(r)},
  {id:'questions',title:'상담 질문지',html:questionsSection(r)},
  {id:'verify',title:'원문 대조',html:verifySection(r)},
 ]
}

/** 보고서 본문 꾸밈. 글자 크기는 --rr-fs를 기준으로 하므로 화면과 인쇄물이 같은 규칙을 쓴다. */
export const REPORT_CSS=`
.rr{font-size:var(--rr-fs,10.5pt);line-height:1.7;color:#0f172a;word-break:keep-all;overflow-wrap:anywhere}
.rr *{box-sizing:border-box}
.rr h3{font-size:1.08em;margin:0 0 .45em;color:#12305f}
.rr h4{font-size:1em;margin:0 0 .3em;display:flex;align-items:center;gap:.5em;flex-wrap:wrap}
.rr p{margin:.3em 0}
.rr b{font-weight:700}
.rr-lead{font-size:1.04em;line-height:1.85;padding:.8em 1em;border-left:.3em solid #1e3a6b;background:#f4f7fc;margin:0 0 1em}
.rr-level{display:inline-flex;align-items:center;gap:.3em;padding:.05em .6em;border:1px solid #94a3b8;border-radius:1em;font-size:.86em;font-weight:700;white-space:nowrap;background:#fff;color:#334155;line-height:1.6}
.rr-level i{font-style:normal}
.rr-level.strong{border-color:#15803d;color:#14532d;background:#e8f6ee}
.rr-level.good{border-color:#1e3a6b;color:#12305f;background:#eaf0fa}
.rr-level.gap{border-color:#b45309;color:#7c3d06;background:#fdf1dc;border-style:dashed}
.rr-level.none{border-style:dotted;color:#475569}
.rr-scroll{overflow-x:auto}
.rr-table{width:100%;border-collapse:collapse;margin:.4em 0 .6em;font-size:.95em}
.rr-table th,.rr-table td{border:1px solid #94a3b8;padding:.4em .55em;text-align:left;vertical-align:top}
.rr-table thead th{background:#12305f;color:#fff;font-weight:700;text-align:center;white-space:nowrap}
.rr-table tbody th{background:#f4f7fc;font-weight:700}
.rr-table tfoot th,.rr-table tfoot td{background:#eef2f7;font-weight:700}
.rr-table tr{break-inside:avoid}
.rr-table thead{display:table-header-group}
.rr-table tfoot{display:table-row-group}
.rr-comp{text-align:center!important;vertical-align:middle!important;white-space:nowrap}
.rr-nowrap{white-space:nowrap}
.rr-dot{text-align:center!important;white-space:nowrap}
.rr-beh{font-size:.82em;white-space:normal!important;line-height:1.3;padding:.35em .1em!important}
.rr-thin{display:block;font-size:.8em;font-weight:600;color:#7c3d06}
.rr-matrix td:last-child{width:52%}
.rr-subjects{table-layout:fixed;min-width:44em}.rr-c-grade{width:4em}.rr-c-subject{width:7em}.rr-c-beh{width:3.1em}.rr-subjects .rr-dot{padding-left:0;padding-right:0}
.rr-questions td:first-child{width:3.2em}.rr-questions td:nth-child(2){width:50%;min-width:13em}.rr-questions td:nth-child(3){min-width:8em}.rr-source.rr-block{display:table;margin:0 0 .25em}
.rr-memo{height:3.6em}
.rr-legend{font-size:.85em;color:#475569;display:flex;flex-wrap:wrap;gap:.4em;align-items:center;margin:0 0 1em}
.rr-two{display:grid;grid-template-columns:1fr 1fr;gap:.8em;margin-bottom:.8em}
.rr-box{border:1px solid #94a3b8;border-radius:.5em;padding:.7em .9em;break-inside:avoid;background:#fff}
.rr-box.rr-warn{border-style:dashed;border-color:#b45309;background:#fffaf0;margin-bottom:.8em}
.rr-keys{display:grid;grid-template-columns:1fr 1fr;gap:.8em;margin:0 0 .8em}
.rr-keys div{display:flex;flex-wrap:wrap;align-items:center;gap:.3em .7em;border:1px solid #94a3b8;border-radius:.5em;padding:.35em .8em;break-inside:avoid}
.rr-keys dt{font-weight:700;color:#12305f}
.rr-keys dd{margin:0;display:flex;flex-wrap:wrap;gap:.3em .4em}
.rr-name{padding:.05em .6em;border:1px solid #475569;border-radius:.4em;font-weight:700;font-size:.93em}
.rr-first td:first-child{width:2.4em}.rr-first tbody th{width:40%}.rr-first .rr-kind{margin-right:.5em}
.rr-kind{display:inline-block;align-self:start;padding:.1em .6em;border:1px solid #475569;border-radius:.4em;font-size:.82em;font-weight:700;white-space:nowrap}
.rr-kind.gap{background:#fdf1dc;border-color:#b45309;color:#7c3d06}
.rr-kind.strength{background:#e8f6ee;border-color:#15803d;color:#14532d}
.rr-ask{font-weight:600;color:#12305f}
.rr-competency{margin-bottom:1.2em}
.rr-comp-title{display:flex;align-items:center;gap:.6em;flex-wrap:wrap;font-size:1.15em!important;padding-bottom:.3em;border-bottom:2px solid #12305f}
.rr-comp-title small{font-size:.75em;font-weight:500;color:#475569}
.rr-element{padding:.7em 0;border-bottom:1px solid #cbd5e1;break-inside:avoid}
.rr-source{display:inline-block;margin-right:.5em;padding:0 .45em;border:1px solid #94a3b8;border-radius:.3em;font-size:.8em;font-weight:600;color:#475569;white-space:nowrap}
.rr-quotes{list-style:none;margin:.4em 0;padding:0}
.rr-quotes li{margin:.25em 0;padding:.3em .7em;border-left:.25em solid #94a3b8;background:#f8fafc;font-size:.93em}
.rr-quotes q{quotes:"“" "”"}
.rr-quotes span{display:inline-block;margin-left:.5em;font-size:.85em;font-weight:700;color:#475569;white-space:nowrap}
.rr-quotes li.unverified{border-left-style:dashed;border-left-color:#b45309}
.rr-quotes li.unverified span{color:#7c3d06}
.rr-flow{display:grid;grid-template-columns:repeat(auto-fit,minmax(12em,1fr));gap:.8em}
.rr-change{padding-top:.4em;border-top:1px dashed #94a3b8}
.rr-change b{display:block;font-size:.88em;color:#475569}
.rr-sub{margin-top:1.2em!important}
.rr-thread{break-inside:avoid;margin:.6em 0}
.rr-thread ol{margin:0;padding-left:1.2em}
.rr-thread li span{display:inline-block;margin-right:.5em;font-weight:700;color:#12305f}
.rr-plan{list-style:none;margin:0;padding:0}
.rr-plan li{padding:.6em 0;border-bottom:1px solid #cbd5e1;break-inside:avoid}
.rr-tag{margin-left:.6em;padding:0 .5em;border:1px solid #94a3b8;border-radius:1em;font-size:.8em;color:#475569;white-space:nowrap}
.rr-checklist{margin:.3em 0;padding-left:1.2em}
.rr-checklist li{margin:.3em 0}
.rr-boxes{list-style:none;padding-left:0}
.rr-boxes li{position:relative;padding-left:1.7em;break-inside:avoid}
.rr-boxes li::before{content:"";position:absolute;left:0;top:.35em;width:.95em;height:.95em;border:1.5px solid #475569;border-radius:.15em}
.rr-line{display:inline-block;min-width:14em;border-bottom:1px solid #475569;height:1.2em;vertical-align:bottom}
.rr-check{margin-top:.8em}
.rr-pick{margin:.6em 0}.rr-pick h4{font-size:1.06em;color:#12305f}.rr-pick h4 .rr-tag{margin-left:0;font-weight:600}
.rr-field b,.rr-lead b{margin-right:.6em;color:#12305f}
.rr-pickdl{margin:.4em 0}.rr-pickdl div{display:grid;grid-template-columns:7.2em 1fr;gap:.6em;padding:.2em 0;border-top:1px dashed #cbd5e1}.rr-pickdl dt{font-weight:700;color:#12305f}.rr-pickdl dd{margin:0}
.rr-route{font-size:.9em}.rr-route th{width:6.4em;white-space:nowrap}
.rr-tier{padding-bottom:.25em;border-bottom:2px solid #12305f}
.rr-note{color:#334155;margin-bottom:.6em!important}
.rr-muted{color:#475569;font-size:.92em}
.rr-empty{color:#475569;padding:.5em 0}
.rr-swipe{display:none;font-size:.9em;font-weight:700;color:#12305f}
@media(max-width:760px){.rr-swipe{display:block}.rr-two,.rr-keys,.rr-pickdl div{grid-template-columns:1fr}.rr-pickdl div{gap:0}.rr-table{font-size:.92em}.rr-matrix td:last-child{min-width:13em}}
`

const PRINT_CSS=`
@page{size:A4 portrait;margin:15mm 15mm 17mm;@bottom-center{content:counter(page) " / " counter(pages);font-size:9pt;color:#475569;font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{background:#e5e7eb}
body{margin:0 auto;padding:18mm 15mm;max-width:210mm;background:#fff;font-family:'Pretendard','Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif}
.rp-head{border-bottom:3px solid #12305f;padding-bottom:8pt;margin-bottom:10pt}
.rp-head h1{font-size:19pt;margin:0 0 6pt;color:#12305f;word-break:keep-all}
.rp-meta{display:flex;flex-wrap:wrap;gap:4pt 18pt;margin:0;font-size:10pt;color:#334155}
.rp-meta div{display:flex;gap:6pt}.rp-meta dt{font-weight:700}.rp-meta dd{margin:0}
.rp-notice{margin:8pt 0 0;font-size:9pt;color:#475569;line-height:1.6}
.rp-section{margin-bottom:16pt}
.rp-section.rp-break{break-before:page}
#summary{font-size:.92em}
#summary .rr-lead{line-height:1.6;padding:.5em .9em;margin-bottom:.6em}
#summary .rr-table{margin:.3em 0 .4em}
#summary .rr-table th,#summary .rr-table td{padding:.2em .5em}
#summary .rr-legend{margin-bottom:.45em}
#summary .rr-keys{margin-bottom:.5em}
.rp-section>h2{font-size:13.5pt;margin:0 0 7pt;padding:3pt 10pt;background:#12305f;color:#fff;break-after:avoid;word-break:keep-all}
.rp-section>h2 span{margin-right:8pt;opacity:.85}
.rp-bar{position:sticky;top:0;display:flex;gap:8px;align-items:center;justify-content:flex-end;margin:-18mm -15mm 12mm;padding:10px 16px;background:#12305f;color:#fff;font-size:14px}
.rp-bar span{margin-right:auto}
.rp-bar button{font:inherit;font-weight:700;padding:8px 16px;border-radius:8px;border:0;background:#f0b23a;color:#12305f;cursor:pointer}
/* A4 인쇄: 본문 폭 180mm에 맞추고, 제목이 쪽 끝에 홀로 남거나 표의 행·카드의 머리가 쪽 경계에서 갈리지 않게 한다. */
.rr h3,.rr h4,.rr-sub,.rr-comp-title,.rr-tier{break-after:avoid}
.rr p,.rr li{orphans:3;widows:3}
.rr-pick{break-inside:auto}.rr-pick h4,.rr-pick .rr-field{break-after:avoid}.rr-pickdl{break-inside:avoid}
.rr-route th{width:5.6em}.rr-route td{word-break:keep-all;overflow-wrap:anywhere}
.rr-subjects{min-width:0}
.rr-table{table-layout:auto}
@media print{.rr-swipe{display:none!important}html{background:#fff}body{padding:0;max-width:none;width:auto}.rp-bar{display:none}.rr-scroll{overflow:visible}.rr{font-size:10pt;line-height:1.6}.rp-head h1{font-size:17pt}.rp-section>h2{font-size:12.5pt}.rr-table{font-size:.93em}.rr-table th,.rr-table td{padding:.3em .45em}.rr-route{font-size:.86em}.rr-lead{padding:.6em .9em}a{color:inherit;text-decoration:none}}
@media(max-width:760px){body{padding:16px}.rp-bar{margin:-16px -16px 16px}}
`

/** 혼자 열 수 있는 보고서 문서(HTML). 인쇄하거나 PDF로 저장하거나 파일로 보관한다. 외부 자원을 부르지 않는다. */
export function buildReportHtml(s:ReportSubject,options:ReportOptions={showIdentity:true}):string{
 const who=options.showIdentity?[s.studentNumber,s.studentName].filter(Boolean).join(' '):''
 const meta=[['학생',who||'표시하지 않음'],['학년',s.grade?`${s.grade}학년`:''],['관심 전공',s.targetMajor],['작성일',dateText(s.createdAt)]].filter(m=>m[1])
 const sections=reportSections(s,'document')
 // 한 장 요약은 첫 쪽에 혼자 두고, 표가 긴 진학 정보와 학생과 마주 앉아 쓰는 상담 질문지는 새 쪽에서 시작한다.
 const breaks=new Set(['elements','admissions','questions'])
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>대륜고 학생 성장 전략 보고서${who?' · '+esc(who):''}</title><style>${REPORT_CSS}${PRINT_CSS}</style></head><body>
<div class="rp-bar"><span>대륜고 학생 성장 전략 보고서 · 인쇄 창에서 ‘PDF로 저장’을 고르면 PDF 파일이 됩니다.</span><button type="button" onclick="window.print()">인쇄·PDF 저장</button></div>
<header class="rp-head"><h1>대륜고 학생 성장 전략 보고서 <small style="font-size:11pt;font-weight:600;color:#475569">교사 상담용</small></h1>
<dl class="rp-meta">${meta.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
<p class="rp-notice">학교생활기록부에 담긴 배움과 성장을 정리한 상담 자료입니다. 점수나 합격 가능성을 매긴 것이 아니며, 학생부 원문과 함께 읽습니다. 학생 개인정보가 들어 있으므로 다 쓴 인쇄물은 파쇄합니다.</p></header>
<main class="rr">${sections.map((sec,i)=>`<section class="rp-section${breaks.has(sec.id)?' rp-break':''}" id="${sec.id}"><h2><span>${i+1}</span>${sec.title}</h2>${sec.html}</section>`).join('')}</main>
</body></html>`
}
