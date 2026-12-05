import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import {RELAY_URL} from '../src/lib/onlineRecord'
import {ELEMENTS,BEHAVIORS,splitByPages,planParts,indexSource,checkQuotes,normalizeChunk,normalizeOverview,mergeLevels,synthesize,runAnalysis,isRecordReport,CHUNK_SCHEMA,OVERVIEW_SCHEMA,CHUNK_SYSTEM,type PartOutput} from '../src/lib/recordAnalysis'
import {RecordStore,toFile,fromFile,currentOwner,fileStem,FILE_FORMAT} from '../src/lib/recordStore'
import {buildReportHtml,reportSections,unverifiedQuotes} from '../src/lib/recordReport'
import {ADMISSION_SCHEMA,ADMISSION_SYSTEM,CATALOG_TEXT,UNIVERSITIES,normalizeAdvice} from '../src/lib/admissionAdvice'
import {STRATEGY_SCHEMA,STRATEGY_KEYS,FIELD_CHARS,normalizeStrategyDraft,fillStrategy,isStrategyDraft} from '../src/lib/strategyDraft'
import {emptyStrategy} from '../src/lib/model'

// 전략 초안 응답: 아홉 항목과 제목
const STRATEGY_OUT={topic:'환경 자료 분석에서 수질 정화 탐구로',...Object.fromEntries(STRATEGY_KEYS.map(key=>[key,`${key} 초안입니다.`]))}

// 진학 정보 응답: 목록에 있는 전형 둘, 같은 대학 세 번째(버림), 목록에 없는 전형(버림), 분야가 틀린 항목(버림)
const ADVICE={interest:'환경 자료를 수학으로 분석하는 데 관심이 이어집니다.',picks:[
 {university:'knu',route:'knu-general',field:'environment',unit:'지어낸학과',tier:'보완',fit:'하천 수질 측정과 회귀 분석 기록이 환경공학과 맞습니다.',prepare:'화학 과목에서 탐구를 이어 갑니다.',check:'모집단위별 수능최저를 확인합니다.'},
 {university:'dgist',route:'DGIST-S01',field:'environment',unit:'기초학부',tier:'현재',fit:'자료 분석과 실험 재측정 기록이 있습니다.',prepare:'',check:''},
 {university:'knu',route:'knu-general',field:'statistics',unit:'',tier:'현재',fit:'회귀식 분석 기록이 있습니다.',prepare:'',check:''},
 {university:'knu',route:'knu-general',field:'chemistry',unit:'',tier:'현재',fit:'세 번째는 버립니다.',prepare:'',check:''},
 {university:'knu',route:'없는전형',field:'environment',unit:'',tier:'현재',fit:'x',prepare:'',check:''},
 {university:'dgist',route:'DGIST-S01',field:'없는분야',unit:'',tier:'현재',fit:'x',prepare:'',check:''},
],cautions:['학교장 추천 인원을 확인합니다.']}

const SOURCE=[
 '[1쪽]','[인적·학적사항 제외]','2. 출결상황','1학년 결석 0 지각 0',
 '[2쪽]','6. 창의적 체험활동상황','동아리활동: 환경 탐구반에서 하천 수질을 측정하고 모둠 발표를 이끎.',
 '[3쪽]','7. 교과학습발달상황','수학: 미세먼지 농도와 풍속의 관계를 회귀식으로 분석함.','통합과학: 실험 결과가 예상과 달라 조건을 바꿔 다시 측정함.',
 '[4쪽]','9. 행동특성 및 종합의견','맡은 일을 끝까지 해내며 친구의 질문에 차분히 답함.',
].join('\n')

const chunkFor=(prompt:string)=>prompt.includes("'교과 세부능력·성적' 부분")?{
 elements:[{id:'inquiry',level:'두드러짐',comment:'자료를 모아 관계를 분석했습니다.',evidence:['미세먼지 농도와 풍속의 관계를 회귀식으로 분석함','원문에 없는 문장입니다'],question:'회귀식을 고른 이유는 무엇인가요?'},{id:'attitude',level:'양호',comment:'다시 측정했습니다.',evidence:['조건을 바꿔 다시 측정함'],question:''},{id:'엉뚱한요소',level:'양호',comment:'x',evidence:[],question:''}],
 subjects:[{subject:'수학',grade:1,topic:'미세먼지와 풍속',summary:'회귀식으로 분석했습니다.',behaviors:['비교·분석','없는행동'],evidence:['회귀식으로 분석함'],thin:false},{subject:'통합과학',grade:1,topic:'',summary:'다시 측정했습니다.',behaviors:['검증·실험','수정·보완'],evidence:[],thin:true}],
 activities:[],courses:[{subject:'수학',grade:1},{subject:'통합사회',grade:1}],suggestions:[{title:'후속 탐구',how:'2학년 과목에서 이어 갑니다.',element:'inquiry'}],cautions:['성적 표가 읽히지 않았습니다.'],
}:prompt.includes("'창의적 체험활동' 부분")?{
 elements:[{id:'leadership',level:'양호',comment:'발표를 이끌었습니다.',evidence:['모둠 발표를 이끎'],question:'발표를 어떻게 준비했나요?'},{id:'inquiry',level:'양호',comment:'수질을 측정했습니다.',evidence:['하천 수질을 측정하고'],question:''}],
 subjects:[],activities:[{area:'동아리활동',grade:1,topic:'하천 수질',role:'발표',summary:'수질을 측정했습니다.',evidence:['하천 수질을 측정하고']}],courses:[],suggestions:[],cautions:[],
}:{
 elements:[{id:'integrity',level:'보완 필요',comment:'기록이 짧습니다.',evidence:['맡은 일을 끝까지 해내며'],question:'꾸준히 맡은 역할이 있나요?'}],subjects:[],activities:[],courses:[],suggestions:[],cautions:[],
}
const OVERVIEW={summary:'환경 주제를 수학과 과학으로 이어 탐구했습니다.',flows:[{grade:1,focus:'환경 자료 분석',change:'출발점입니다.'}],threads:[{theme:'환경',steps:[{grade:1,where:'수학',what:'회귀 분석'},{grade:1,where:'동아리',what:'수질 측정'}]}],cautions:[]}
const auth={token:async()=>'tok'}
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})

test('rubric has ten elements in three competencies and seven behaviours',()=>{
 assert.equal(ELEMENTS.length,10);assert.equal(new Set(ELEMENTS.map(e=>e.id)).size,10)
 assert.deepEqual([...new Set(ELEMENTS.map(e=>e.competency))],['academic','career','community'])
 assert.equal(BEHAVIORS.length,7)
 for(const e of ELEMENTS)assert.ok(CHUNK_SYSTEM.includes(e.label))
})

test('schemas use only single string types that the relay accepts',()=>{
 const walk=(n:unknown):void=>{if(!n||typeof n!=='object')return;const o=n as Record<string,unknown>;if('type' in o&&typeof o.properties!=='undefined'||'type' in o&&('items' in o||'enum' in o||'description' in o))assert.ok(typeof o.type==='string'&&['object','array','string','integer','number','boolean'].includes(o.type),JSON.stringify(o.type));for(const v of Object.values(o))walk(v)}
 walk(CHUNK_SCHEMA);walk(OVERVIEW_SCHEMA);walk(ADMISSION_SCHEMA);walk(STRATEGY_SCHEMA)
 assert.ok(!/\["integer","null"\]/.test(JSON.stringify([CHUNK_SCHEMA,OVERVIEW_SCHEMA,ADMISSION_SCHEMA,STRATEGY_SCHEMA])))
})

test('splitByPages cuts on page marks without losing text',()=>{
 const text=Array.from({length:6},(_,i)=>`[${i+1}쪽]\n${'가'.repeat(40)}\n`).join('')
 const pieces=splitByPages(text,100)
 assert.equal(pieces.join(''),text)
 assert.ok(pieces.length>=3)
 for(const p of pieces)assert.match(p,/^\[\d+쪽\]\n/)
 assert.deepEqual(splitByPages('짧은 글',100),['짧은 글'])
})

test('planParts makes one overview, grouped parts, one admissions part and one strategy part; falls back to the whole text',()=>{
 assert.deepEqual(planParts(SOURCE).map(p=>p.id),['overview','subjects','creative','etc','admissions','strategy'])
 assert.deepEqual(planParts('[1쪽]\n제목이 없는 글이 서른 자를 넘도록 충분히 길게 적혀 있는 학생부 본문입니다.').map(p=>p.id),['overview','whole','admissions','strategy'])
})

test('checkQuotes verifies quotes and finds their page and section',()=>{
 const q=checkQuotes(['회귀식으로  분석함','지어낸 문장입니다','회귀식으로  분석함',3],indexSource(SOURCE))
 assert.deepEqual(q,[{text:'회귀식으로  분석함',verified:true,page:3,section:'교과학습발달상황'},{text:'지어낸 문장입니다',verified:false}])
})

test('normalizers keep only valid fields',()=>{
 const c=normalizeChunk(chunkFor("'교과 세부능력·성적' 부분"),indexSource(SOURCE))
 assert.deepEqual(c.elements.map(e=>e.id),['inquiry','attitude'])
 assert.deepEqual(c.subjects[0]!.behaviors,['비교·분석'])
 assert.deepEqual(normalizeChunk(null,indexSource(SOURCE)).elements,[])
 assert.equal(normalizeOverview({summary:' s ',flows:[{grade:7,focus:'x'}],threads:[{theme:'t',steps:[{where:'a'}]}]}).flows.length,0)
 assert.equal(normalizeOverview({threads:[{theme:'t',steps:[{where:'a'}]}]}).threads.length,0)
})

test('mergeLevels ignores 근거 부족 and averages the rest',()=>{
 assert.equal(mergeLevels([]),'근거 부족');assert.equal(mergeLevels(['근거 부족']),'근거 부족')
 assert.equal(mergeLevels(['두드러짐','양호']),'두드러짐');assert.equal(mergeLevels(['양호','보완 필요','근거 부족']),'양호');assert.equal(mergeLevels(['보완 필요']),'보완 필요')
})

async function analyze(fail?:string){
 const seen:{url:string;init:RequestInit}[]=[]
 const result=await runAnalysis(SOURCE,{grade:2,targetMajor:'환경공학'},{auth,fetchImpl:async(url,init)=>{
  seen.push({url:String(url),init:init!})
  const body=JSON.parse(String(init!.body))
  if(fail&&body.prompt.includes(fail))return reply({},500)
  return reply({text:JSON.stringify(body.schema.properties.picks?ADVICE:body.schema.properties.student_message?STRATEGY_OUT:body.prompt.includes('학교생활기록부 글 전체')?OVERVIEW:chunkFor(body.prompt))})
 }})
 return {seen,...result}
}

test('every AI request goes to the relay and carries only redacted source text, never analysis results',async()=>{
 const {seen,report}=await analyze()
 assert.equal(seen.length,6)
 const resultTexts=['자료를 모아 관계를 분석했습니다.','발표를 이끌었습니다.','환경 주제를 수학과 과학으로 이어 탐구했습니다.','회귀식을 고른 이유는 무엇인가요?','후속 탐구']
 for(const call of seen){
  assert.equal(call.url,RELAY_URL)
  const body=JSON.parse(String(call.init.body))
  assert.deepEqual(Object.keys(body).sort(),['label','maxOutputTokens','prompt','schema','systemInstruction','temperature'])
  assert.ok([CHUNK_SCHEMA,OVERVIEW_SCHEMA,ADMISSION_SCHEMA,STRATEGY_SCHEMA].some(s=>JSON.stringify(s)===JSON.stringify(body.schema)))
  // 대학·전형 목록은 고정된 지시문에만 싣고, 요청 본문에는 넣지 않는다.
  assert.equal(body.systemInstruction.includes(CATALOG_TEXT),body.systemInstruction===ADMISSION_SYSTEM);assert.ok(!body.prompt.includes('■ knu'))
  const m=/<학생부>\n([\s\S]*)\n<\/학생부>/.exec(body.prompt)
  const sourceLines=new Set(SOURCE.split('\n'))
  assert.ok(m&&m[1]!.split('\n').every(line=>!line||sourceLines.has(line)),'요청 본문은 보낸 글의 줄로만 이루어져야 한다')
  for(const t of resultTexts)assert.ok(!String(call.init.body).includes(t),t)
 }
 assert.ok(isRecordReport(report))
})

test('synthesis merges elements, subjects and priorities in code',async()=>{
 const {report}=await analyze()
 const el=(id:string)=>report.elements.find(e=>e.id===id)!
 assert.equal(report.elements.length,10)
 assert.equal(el('inquiry').level,'두드러짐');assert.equal(el('inquiry').comments.length,2)
 assert.equal(el('inquiry').evidence[0]!.verified,true);assert.equal(el('inquiry').evidence.at(-1)!.verified,false)
 assert.equal(el('integrity').level,'보완 필요');assert.equal(el('care').level,'근거 부족')
 assert.equal(report.competencies.academic,'두드러짐')
 assert.deepEqual(report.subjects.map(s=>s.subject),['수학','통합과학'])
 assert.deepEqual(report.courses.map(c=>c.subject).sort(),['수학','통합과학','통합사회'])
 assert.equal(report.priorities[0]!.kind,'gap');assert.equal(report.priorities[0]!.element,'integrity')
 assert.ok(report.priorities.some(p=>p.kind==='check'));assert.ok(report.priorities.length<=5)
 assert.equal(report.summary,OVERVIEW.summary);assert.equal(report.threads.length,1)
 assert.ok(report.parts.every(p=>p.state==='done'))
 assert.equal(unverifiedQuotes(report).length,1)
})

test('a failed part is marked, kept out of the result, and can be retried alone',async()=>{
 const first=await analyze("'창의적 체험활동' 부분")
 assert.deepEqual(first.report.parts.filter(p=>p.state==='failed').map(p=>p.id),['creative'])
 assert.equal(first.report.elements.find(e=>e.id==='leadership')!.level,'근거 부족')
 assert.ok(first.report.cautions.some(c=>c.includes('창의적 체험활동')))
 let calls=0
 const again=await runAnalysis(SOURCE,{},{auth,previous:first.outputs,fetchImpl:async(_u,init)=>{calls++;return reply({text:JSON.stringify(chunkFor(JSON.parse(String(init!.body)).prompt))})}})
 assert.equal(calls,1);assert.equal(again.report.elements.find(e=>e.id==='leadership')!.level,'양호')
 await assert.rejects(runAnalysis(SOURCE,{},{auth,fetchImpl:async()=>reply({},500)}),/혼잡/)
 await assert.rejects(runAnalysis(SOURCE,{},{auth,fetchImpl:async()=>reply({code:'EDUCATOR_ONLY'},403)}),/승인된 교사/)
})

test('synthesize works without any network access',()=>{
 const outputs:PartOutput[]=[{part:{id:'whole',kind:'whole',label:'학생부 전체'},chars:10,chunk:normalizeChunk({},indexSource(''))}]
 const fetchBefore=globalThis.fetch;let called=false
 globalThis.fetch=(async()=>{called=true;throw new Error('no network')}) as typeof fetch
 try{const r=synthesize(outputs);assert.ok(isRecordReport(r));assert.ok(r.elements.every(e=>e.level==='근거 부족'))}finally{globalThis.fetch=fetchBefore}
 assert.equal(called,false)
})

test('browser store keeps analyses per teacher, without source text, and never calls the network',async()=>{
 const {report}=await analyze()
 const fetchBefore=globalThis.fetch;let called=false
 globalThis.fetch=(async()=>{called=true;throw new Error('no network')}) as typeof fetch
 try{
  const mine=new RecordStore('teacher-a'),other=new RecordStore('teacher-b')
  await mine.clear();await other.clear()
  const saved=await mine.put({caseId:'c1',studentNumber:'10101',studentName:'김합성',grade:2,targetMajor:'환경공학',fileName:'a.pdf',report})
  await mine.put({caseId:'c2',studentNumber:'10102',studentName:'이합성',grade:2,targetMajor:'',fileName:'b.pdf',report})
  assert.deepEqual(Object.keys(saved).sort(),['caseId','createdAt','fileName','grade','id','owner','report','studentName','studentNumber','targetMajor'])
  assert.ok(!JSON.stringify(saved).includes('[인적·학적사항 제외]'))
  assert.equal((await mine.list()).length,2);assert.equal((await mine.list('c1')).length,1);assert.equal((await other.list()).length,0)
  await other.remove(saved.id);assert.equal((await mine.list()).length,2)

  const file=toFile(saved)
  assert.equal(file.format,FILE_FORMAT);assert.ok(!('owner' in file.analysis))
  const back=fromFile(JSON.stringify(file))
  assert.equal(back.studentNumber,'10101');assert.deepEqual(back.report,report)
  assert.throws(()=>fromFile('{"format":"x"}'),/백업 파일이 아닙니다/);assert.throws(()=>fromFile('깨진 파일'),/백업 파일이 아닙니다/)
  assert.throws(()=>fromFile(JSON.stringify({...file,analysis:{...file.analysis,report:{...report,elements:[]}}})),/백업 파일이 아닙니다/)
  assert.equal(fileStem(saved),`학생부분석_10101_${saved.createdAt.slice(0,10)}`)

  await mine.remove(saved.id);assert.equal((await mine.list()).length,1)
  assert.equal(await mine.clear(),1);assert.equal((await mine.list()).length,0)
 }finally{globalThis.fetch=fetchBefore}
 assert.equal(called,false)
 const token='h.'+Buffer.from(JSON.stringify({sub:'user-1'})).toString('base64url')+'.s'
 assert.equal(currentOwner({getItem:()=>JSON.stringify({token})}),'user-1')
 assert.equal(currentOwner({getItem:()=>null}),'this-browser')
})

test('admission advice keeps only catalogued routes and fields, two per university, and listed unit names',async()=>{
 assert.equal(UNIVERSITIES.length,17)
 for(const u of UNIVERSITIES)assert.ok(u.routes.length>0&&u.routes.every(r=>r.id&&r.name&&r.selection.length),u.id)
 assert.ok(!/합격선|경쟁률|\d+명 모집/.test(CATALOG_TEXT))
 const advice=normalizeAdvice(ADVICE)
 assert.deepEqual(advice.picks.map(p=>[p.university,p.field,p.tier,p.unit]),[['dgist','environment','now','기초학부'],['knu','statistics','now',''],['knu','environment','effort','']])
 assert.deepEqual(normalizeAdvice(null),{grade:null,interest:'',picks:[],cautions:[]})
 const {report}=await analyze()
 assert.deepEqual(report.admissions,advice);assert.deepEqual(report.parts.slice(-2).map(p=>p.id),['admissions','strategy'])
 const failed=await analyze('■ 없는 문자열')
 assert.ok(failed.report.admissions)
 // 진학 정보만 실패해도 나머지 보고서는 나오고, 그 부분만 다시 부를 수 있다.
 let n=0
 const partial=await runAnalysis(SOURCE,{},{auth,fetchImpl:async(_u,init)=>{const body=JSON.parse(String(init!.body));if(body.schema.properties.picks)return reply({},500);return reply({text:JSON.stringify(body.schema.properties.student_message?STRATEGY_OUT:body.prompt.includes('학교생활기록부 글 전체')?OVERVIEW:chunkFor(body.prompt))})}})
 assert.equal(partial.report.admissions,undefined);assert.deepEqual(partial.report.parts.filter(p=>p.state==='failed').map(p=>p.id),['admissions'])
 const html=reportSections({studentNumber:'1',studentName:'',grade:2,targetMajor:'',createdAt:'',report:partial.report}).find(s=>s.id==='admissions')!.html
 assert.ok(html.includes('진학 정보를 만들지 못했습니다'))
 const again=await runAnalysis(SOURCE,{},{auth,previous:partial.outputs,fetchImpl:async()=>{n++;return reply({text:JSON.stringify(ADVICE)})}})
 assert.equal(n,1);assert.equal(again.report.admissions!.picks.length,3)
 // 진학 정보가 생기기 전에 저장한 결과도 그대로 열린다.
 const {admissions:_,...old}=report
 assert.ok(isRecordReport(old));assert.ok(isRecordReport(report));assert.ok(!isRecordReport({...report,admissions:{picks:'x'}}))
})

test('strategy draft is written from the record alone, kept with the report, and fills only what the teacher allows',async()=>{
 const {report,seen}=await analyze()
 assert.equal(report.strategy!.topic,STRATEGY_OUT.topic)
 for(const key of STRATEGY_KEYS)assert.equal(report.strategy!.strategy[key],`${key} 초안입니다.`)
 // 전략 초안 요청도 가린 학생부 글만 싣는다(학생 기본자료·상담·분석 결과 없음).
 const call=seen.map(c=>JSON.parse(String(c.init.body))).find(b=>b.schema.properties.student_message)!
 assert.ok(/<학생부>\n[\s\S]*\n<\/학생부>/.test(call.prompt));assert.ok(!call.prompt.includes('자료를 모아 관계를 분석했습니다.'))
 assert.equal(normalizeStrategyDraft({topic:'x'}),null);assert.equal(normalizeStrategyDraft(null),null)
 assert.equal(normalizeStrategyDraft({strengths:'가'.repeat(FIELD_CHARS+50)})!.strategy.strengths.length,FIELD_CHARS)
 assert.ok(isStrategyDraft(report.strategy));assert.ok(!isStrategyDraft({topic:'t',strategy:{strengths:1}}))
 // 빈 항목만 채우고, 교사가 허락할 때에만 쓴 내용을 바꾼다.
 const mine={...emptyStrategy(),strengths:'교사가 쓴 강점'}
 const kept=fillStrategy(mine,report.strategy!.strategy)
 assert.equal(kept.strategy.strengths,'교사가 쓴 강점');assert.equal(kept.filled,8)
 const replaced=fillStrategy(mine,report.strategy!.strategy,true)
 assert.equal(replaced.strategy.strengths,'strengths 초안입니다.');assert.equal(replaced.filled,9)
 // 초안이 비어 오면 그 부분만 실패로 남고 보고서는 나온다.
 const empty=await runAnalysis(SOURCE,{},{auth,fetchImpl:async(_u,init)=>{const body=JSON.parse(String(init!.body));return reply({text:JSON.stringify(body.schema.properties.picks?ADVICE:body.schema.properties.student_message?{topic:''}:body.prompt.includes('학교생활기록부 글 전체')?OVERVIEW:chunkFor(body.prompt))})}})
 assert.equal(empty.report.strategy,undefined);assert.deepEqual(empty.report.parts.filter(p=>p.state==='failed').map(p=>p.id),['strategy'])
 const {strategy:_,...old}=report
 assert.ok(isRecordReport(old));assert.ok(!isRecordReport({...report,strategy:{topic:1}}))
})

test('report shows ten sections in order, escapes text, and can hide identity',async()=>{
 const {report}=await analyze()
 report.summary='<script>alert(1)</script> 요약'
 const subject={studentNumber:'10101',studentName:'김합성',grade:2,targetMajor:'환경공학',createdAt:'2026-12-04T01:00:00.000Z',report}
 assert.deepEqual(reportSections(subject).map(s=>s.title),['한 장 요약','역량별 상세','학년별 흐름','과목별 세특','비교과 활동','이수 과목','진학 정보','남은 학기 제안','상담 질문지','원문 대조'])
 const html=buildReportHtml(subject,{showIdentity:true})
 for(const text of ['경북대학교','일반학생전형','환경학·환경공학','현재 성적과 기록으로 지원을 검토할 수 있는 대학·학과','남은 학기에 성적과 기록을 보완하면 지원을 검토할 수 있는 대학·학과','합격 가능성을 뜻하지 않습니다','대륜고 학생 성장 전략 보고서','학교장 추천 인원을 확인합니다.'])assert.ok(html.includes(text),text)
 assert.ok(!html.includes('지어낸학과'))
 assert.ok(!html.includes('<script>alert'));assert.ok(html.includes('&lt;script&gt;'))
 assert.ok(!/(?:src|href)=["']?https?:/.test(html),'외부 자원을 부르지 않는다')
 for(const e of ELEMENTS)assert.ok(html.includes(e.label))
 assert.ok(html.includes('3쪽 · 교과학습발달상황'))
 // 내보내는 보고서에는 작성 도구의 흔적이 없다: AI·서버 같은 낱말, 원문 대조 절, 확인되지 않은 인용문.
 const body=html.slice(html.indexOf('<body'))
 for(const word of ['서버','브라우저','원문 대조','원문에 없는 문장입니다','분석하지 못'])assert.ok(!body.includes(word),word)
 assert.ok(!/(^|[^A-Za-z])AI([^A-Za-z]|$)/.test(body),'AI라는 낱말(KAIST 같은 이름 안의 글자는 제외)')
 assert.deepEqual(reportSections(subject,'document').map(s=>s.id),['summary','elements','flow','subjects','activities','courses','admissions','plan','questions'])
 assert.ok(reportSections(subject).find(s=>s.id==='elements')!.html.includes('원문 대조 필요'),'화면에서는 대조할 인용문을 보여 준다')
 const {admissions:_a,...noAdvice}=report
 assert.ok(!reportSections({...subject,report:noAdvice},'document').some(s=>s.id==='admissions'))
 assert.match(html,/@page\{size:A4 portrait/)
 assert.ok(html.includes('10101 김합성'))
 const anonymous=buildReportHtml(subject,{showIdentity:false})
 assert.ok(!anonymous.includes('김합성'));assert.ok(!anonymous.includes('10101'))
 assert.match(html,/@page\{size:A4/);assert.match(html,/counter\(page\)/)
})
