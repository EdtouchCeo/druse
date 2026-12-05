import {test,expect,type Page} from '@playwright/test'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {emptyStrategy} from '../src/lib/model'
import type {CounselingCase} from '../src/lib/types'

// 합성 자료만 쓴다. 실제 학생·교사 정보는 없다.
const here=path.dirname(fileURLToPath(import.meta.url))
const VENDOR=path.resolve(here,'../../../output/web/counseling/vendor')
const OUT=path.resolve(here,'../test-results/record-analysis')
const RELAY='https://service-63986215827.us-west1.run.app/api/llm/generate-open'

const RECORD_HTML=`<!doctype html><html lang="ko"><meta charset="utf-8"><style>body{font-family:'Malgun Gothic',sans-serif;font-size:11pt;line-height:1.7}h2{font-size:12pt;margin:14pt 0 4pt}section{break-after:page}</style><body>
<section><h2>1. 인적·학적사항</h2><p>성명: 합성학생 성별: 남 주민등록번호: 090101-3123456</p><p>주소: 대구광역시 수성구 합성로 1</p><p>2026년 3월 2일 합성고등학교 제1학년 입학</p>
<h2>2. 출결상황</h2><p>1학년 수업일수 190 결석 0 지각 0 조퇴 0 개근</p><p>2학년 수업일수 190 결석 1 지각 0 조퇴 0 질병결석 1일</p>
<h2>3. 수상경력</h2><p>교내 과학탐구대회 장려상 합성고등학교장</p></section>
<section><h2>5. 학교폭력 조치상황 관리</h2><p>해당 사항 없음</p>
<h2>6. 창의적 체험활동상황</h2><p>1학년 자율활동: 학급 환경 부장으로 분리배출 기준표를 만들어 학급에 안내함.</p><p>1학년 동아리활동: 환경탐구반에서 하천 세 지점의 수질을 측정하고 박동료와 함께 결과를 그래프로 정리해 모둠 발표를 이끎.</p><p>2학년 진로활동: 환경공학 연구원 강연을 듣고 미세먼지 저감 기술의 원리를 조사해 보고서로 정리함. 합성학생은 강연 뒤 질문 세 가지를 정리해 제출함.</p><p>2학년 봉사활동: 교내 멘토링에서 1학년 학생의 수학 질문을 한 학기 동안 도움.</p></section>
<section><h2>7. 교과학습발달상황</h2><p>1학년 1학기 공통수학1 4단위 성취도 A, 통합과학1 4단위 성취도 A, 공통국어1 4단위 성취도 B, 통합사회1 3단위 성취도 B</p><p>공통수학1: 미세먼지 농도와 풍속의 관계를 공공 자료로 모아 회귀식으로 분석함. 예측값과 실제값의 차이를 표로 비교하고 풍향 변수를 더해 식을 고침.</p><p>통합과학1: 산성비 실험에서 결과가 예상과 달라 용액 농도 조건을 바꿔 다시 측정함. 오차 원인을 세 가지로 나누어 발표함.</p><p>공통국어1: 설득하는 글쓰기 단원을 학습함. 논설문의 구조를 이해함.</p><p>통합사회1: 지역 하천 오염 사례를 조사해 지자체 조례와 비교하고 개선안을 제안하는 글을 씀.</p></section>
<section><p>2학년 1학기 대수 4단위 성취도 A, 화학 4단위 성취도 B, 생명과학 4단위 성취도 A, 영어1 4단위 성취도 C</p><p>대수: 지수함수로 오염 물질의 반감기를 계산하는 문제를 스스로 만들어 풀고 풀이를 친구들에게 설명함.</p><p>화학: 수질 정화에 쓰이는 응집제의 원리를 조사하고 농도에 따른 탁도 변화를 실험으로 확인함. 실험 설계의 한계를 보고서에 밝힘.</p><p>생명과학: 하천 생태계의 지표종을 조사해 수질 등급과 견주어 설명함.</p><p>영어1: 환경 관련 지문을 읽음.</p>
<h2>8. 독서활동상황</h2><p>침묵의 봄(레이첼 카슨), 숫자는 어떻게 진실을 말하는가</p>
<h2>9. 행동특성 및 종합의견</h2><p>1학년: 맡은 일을 끝까지 해내며 친구의 질문에 차분히 답함. 연락처 010-1234-5678</p><p>2학년: 모둠 활동에서 의견이 갈릴 때 자료를 근거로 조정함. 발표 준비를 미루는 일이 있어 일정 관리를 도움받음. 1학년 1반 1번 10101</p></section></body></html>`

const el=(id:string,level:string,comment:string,evidence:string[],question='')=>({id,level,comment,evidence,question})
const SUBJECTS_OUT={
 elements:[
  el('achievement','양호','주요 과목의 성취도가 A와 B로 고르게 나타납니다. 영어1은 C로 다른 과목보다 낮습니다.',['대수 4단위 성취도 A'],'영어1 성취가 낮았던 까닭은 무엇인가요?'),
  el('attitude','두드러짐','결과가 예상과 다를 때 조건을 바꿔 다시 확인하는 태도가 여러 과목에서 확인됩니다.',['용액 농도 조건을 바꿔 다시 측정함','풍향 변수를 더해 식을 고침'],'다시 측정하기로 한 판단은 어떻게 내렸나요?'),
  el('inquiry','두드러짐','공공 자료를 모아 분석하고 한계를 스스로 밝히는 과정이 구체적으로 기록되어 있습니다.',['미세먼지 농도와 풍속의 관계를 공공 자료로 모아 회귀식으로 분석함','실험 설계의 한계를 보고서에 밝힘','이 문장은 원문에 없는 문장입니다'],'회귀식을 고른 이유는 무엇인가요?'),
  el('course_effort','양호','과학 과목을 화학과 생명과학으로 넓혀 이수했습니다. 물리학 이수 여부는 기록에 없습니다.',['화학 4단위 성취도 B'],'3학년에 고를 과학 과목은 무엇인가요?'),
  el('course_achievement','양호','환경공학과 가까운 화학의 성취도는 B입니다. 탐구 기록은 구체적입니다.',['농도에 따른 탁도 변화를 실험으로 확인함'],''),
 ],
 subjects:[
  {subject:'공통수학1',grade:1,topic:'미세먼지 농도와 풍속',summary:'공공 자료를 모아 회귀식으로 분석하고 변수를 더해 식을 고쳤습니다.',behaviors:['자료 탐색','비교·분석','수정·보완'],evidence:['예측값과 실제값의 차이를 표로 비교하고'],thin:false},
  {subject:'통합과학1',grade:1,topic:'산성비 실험',summary:'조건을 바꿔 다시 측정하고 오차 원인을 나누어 발표했습니다.',behaviors:['검증·실험','수정·보완','발표·공유'],evidence:['오차 원인을 세 가지로 나누어 발표함'],thin:false},
  {subject:'공통국어1',grade:1,topic:'',summary:'단원 학습 내용만 기록되어 있습니다.',behaviors:[],evidence:[],thin:true},
  {subject:'통합사회1',grade:1,topic:'지역 하천 오염',summary:'사례를 조례와 비교하고 개선안을 제안했습니다.',behaviors:['자료 탐색','비교·분석'],evidence:['지자체 조례와 비교하고 개선안을 제안하는 글을 씀'],thin:false},
  {subject:'대수',grade:2,topic:'오염 물질의 반감기',summary:'문제를 스스로 만들어 풀고 친구들에게 설명했습니다.',behaviors:['질문','발표·공유'],evidence:['풀이를 친구들에게 설명함'],thin:false},
  {subject:'화학',grade:2,topic:'응집제와 탁도',summary:'원리를 조사하고 실험으로 확인한 뒤 한계를 밝혔습니다.',behaviors:['자료 탐색','검증·실험','수정·보완'],evidence:['실험 설계의 한계를 보고서에 밝힘'],thin:false},
  {subject:'생명과학',grade:2,topic:'하천 지표종',summary:'지표종을 조사해 수질 등급과 견주어 설명했습니다.',behaviors:['자료 탐색','비교·분석'],evidence:['수질 등급과 견주어 설명함'],thin:false},
  {subject:'영어1',grade:2,topic:'',summary:'지문을 읽었다는 기록만 있습니다.',behaviors:[],evidence:[],thin:true},
 ],
 activities:[],courses:[{subject:'공통수학1',grade:1},{subject:'통합과학1',grade:1},{subject:'공통국어1',grade:1},{subject:'통합사회1',grade:1},{subject:'대수',grade:2},{subject:'화학',grade:2},{subject:'생명과학',grade:2},{subject:'영어1',grade:2}],
 suggestions:[{title:'수질 탐구를 통계로 잇기',how:'3학년 확률과 통계 수업에서 1학년 수질 측정 자료를 다시 분석해 봅니다.',element:'inquiry'},{title:'영어 지문과 전공 연결',how:'영어 수업에서 환경 기술 관련 글을 골라 요약 발표를 맡아 봅니다.',element:'achievement'}],
 cautions:['성적 표의 석차등급은 읽히지 않았습니다. 성취도만 반영했습니다.'],
}
const CREATIVE_OUT={
 elements:[
  el('career_exploration','두드러짐','강연을 들은 뒤 원리를 조사해 보고서로 정리하는 등 진로 탐색이 학습으로 이어졌습니다.',['미세먼지 저감 기술의 원리를 조사해 보고서로 정리함'],'강연 뒤에 더 알아본 것은 무엇인가요?'),
  el('collaboration','양호','모둠에서 결과를 정리하고 발표를 이끈 기록이 있습니다.',['결과를 그래프로 정리해 모둠 발표를 이끎'],'모둠에서 맡은 일은 무엇이었나요?'),
  el('care','양호','한 학기 동안 후배의 수학 질문을 도왔습니다.',['1학년 학생의 수학 질문을 한 학기 동안 도움'],''),
  el('leadership','양호','학급 환경 부장으로 기준표를 만들어 안내했습니다.',['분리배출 기준표를 만들어 학급에 안내함'],'기준표를 만들 때 어려웠던 점은 무엇인가요?'),
 ],
 subjects:[],
 activities:[
  {area:'자율활동',grade:1,topic:'분리배출 기준표',role:'학급 환경 부장',summary:'기준표를 만들어 학급에 안내했습니다.',evidence:['분리배출 기준표를 만들어 학급에 안내함']},
  {area:'동아리활동',grade:1,topic:'하천 수질 측정',role:'모둠 발표',summary:'세 지점의 수질을 측정하고 그래프로 정리했습니다.',evidence:['하천 세 지점의 수질을 측정하고']},
  {area:'진로활동',grade:2,topic:'미세먼지 저감 기술',role:'',summary:'강연 뒤 원리를 조사해 보고서로 정리했습니다.',evidence:['질문 세 가지를 정리해 제출함']},
  {area:'봉사활동',grade:2,topic:'교내 멘토링',role:'멘토',summary:'후배의 수학 질문을 한 학기 동안 도왔습니다.',evidence:[]},
 ],courses:[],suggestions:[{title:'동아리 측정을 한 번 더',how:'같은 지점을 다시 측정해 1학년 결과와 견주어 봅니다.',element:'career_exploration'}],cautions:[],
}
const ETC_OUT={
 elements:[el('integrity','보완 필요','출결은 성실하지만 발표 준비를 미루는 일이 있다는 기록이 있습니다.',['발표 준비를 미루는 일이 있어 일정 관리를 도움받음'],'발표 준비 일정을 어떻게 세우고 있나요?'),el('collaboration','두드러짐','의견이 갈릴 때 자료를 근거로 조정했습니다.',['의견이 갈릴 때 자료를 근거로 조정함'],'')],
 subjects:[],activities:[{area:'독서활동',grade:null,topic:'침묵의 봄',role:'',summary:'환경 주제의 책을 읽었습니다.',evidence:['침묵의 봄']}],courses:[],suggestions:[],cautions:[],
}
const OVERVIEW_OUT={
 summary:'환경 문제를 자료로 설명하려는 관심이 1학년 수학·과학 탐구에서 시작해 2학년 화학·생명과학 실험으로 이어집니다. 결과가 예상과 다를 때 조건을 바꿔 다시 확인하는 태도가 여러 과목에서 되풀이됩니다. 국어와 영어의 기록은 수업 내용 위주여서 학생의 행동을 확인하기 어렵습니다. 발표 준비 일정 관리는 상담에서 다룰 필요가 있습니다.',
 flows:[{grade:1,focus:'미세먼지와 하천 수질을 자료로 분석하는 탐구가 중심입니다.',change:'출발점입니다.'},{grade:2,focus:'응집제 실험, 지표종 조사처럼 수질 정화의 원리를 실험으로 확인합니다.',change:'자료 분석에서 실험 설계와 한계 점검으로 넓어졌습니다.'}],
 threads:[{theme:'하천 수질',steps:[{grade:1,where:'동아리활동',what:'세 지점의 수질 측정'},{grade:1,where:'통합사회1',what:'오염 사례와 조례 비교'},{grade:2,where:'화학',what:'응집제와 탁도 실험'},{grade:2,where:'생명과학',what:'지표종과 수질 등급'}]}],
 cautions:[],
}
const ADVICE_OUT={grades:[4,4,3,3,4,4].map((credits,i)=>({subject:'과목'+i,credits,rank:i<2?2:1})),interest:'환경 문제를 자료와 실험으로 설명하려는 관심이 이어집니다.',picks:[
 {university:'knu',route:'knu-general',field:'environment',unit:'',tier:'현재',fit:'하천 수질 측정과 응집제 실험 기록이 환경공학과 맞습니다.',prepare:'화학 탐구를 3학년 과목에서 이어 갑니다.',check:'모집단위별 수능최저 적용 여부를 확인합니다.'},
 {university:'dgist',route:'DGIST-S01',field:'environment',unit:'기초학부',tier:'보완',fit:'자료 분석과 실험 재측정 기록이 있습니다.',prepare:'수학·과학 심화 과목의 탐구 기록을 더 쌓습니다.',check:'서류 100% 전형이므로 학생부 기록을 다시 확인합니다.'},
],cautions:[]}
const STRATEGY_OUT={topic:'환경 자료 분석에서 수질 정화 탐구로',target_major:'환경공학(탐색 중)',target_path:'수질 문제를 자료와 실험으로 설명하는 방향을 이어 갑니다.',strengths:'1학년 공통수학1에서 회귀식으로 자료를 분석했습니다.',gaps:'발표 준비 일정을 스스로 세우는 연습이 필요합니다.',subject_plan:'과목: 화학 관련 선택과목(학교 개설·이수 조건 확인)\n핵심 개념: 반응 속도',inquiry_plan:'주제: 응집제 농도와 탁도\n핵심 질문: 농도에 따라 탁도는 어떻게 달라지는가',activity_plan:'영역: 동아리활동\n준비 방향: 같은 지점을 다시 측정합니다.',semester_plan:'단계: 2학년 2학기\n탐구 질문: 수질 정화의 원리',student_message:'먼저 준비할 것\n- 측정 기록을 다시 읽어 봅니다.'}
const answer=(prompt:string,schema?:{properties?:Record<string,unknown>})=>schema?.properties?.student_message?STRATEGY_OUT:schema?.properties?.picks?ADVICE_OUT:prompt.includes('학교생활기록부 글 전체')?OVERVIEW_OUT:prompt.includes("'교과 세부능력·성적' 부분")?SUBJECTS_OUT:prompt.includes("'창의적 체험활동' 부분")?CREATIVE_OUT:ETC_OUT

const freshCase=():CounselingCase=>({schema_version:1,id:'cloud-case',revision:1,privacy:'standard',created_at:'2026-09-11',updated_at:'2026-09-11',origin:'teacher',student:{student_id:'assigned-student',student_number:'10101',academic_year:2026,school_stage:'high',grade:2,name:'합성학생'},teacher:{display_name:'합성교사'},current_session_id:'cloud-session',sessions:[{id:'cloud-session',date:'2026-09-11',topic:'질문 정하기',student_question:'',context:'',evidence_notes:'',teacher_opinion:'',actions:[],next_date:'',record:null,analysis:null,review:null,confirmed:null,workflow_version:2,strategy:{...emptyStrategy(),target_major:'환경공학'}} as CounselingCase['sessions'][number]]})

async function setup(page:Page){
 let value=freshCase()
 const server:{method:string;path:string;body:string}[]=[],relay:{headers:Record<string,string>;body:Record<string,unknown>}[]=[],other:string[]=[]
 await page.addInitScript(()=>localStorage.setItem('dr_sess_v1',JSON.stringify({token:'synthetic-session-token'})))
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.href.startsWith(RELAY)){
   const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'}
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors})
   const body=req.postDataJSON();relay.push({headers:req.headers(),body})
   return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({text:JSON.stringify(answer(String(body.prompt),body.schema))})})
  }
  if(url.hostname!=='counseling.test'){other.push(url.href);return route.abort()}
  if(url.pathname.startsWith('/counseling/vendor/')){
   const file=path.join(VENDOR,url.pathname.slice('/counseling/vendor/'.length))
   return route.fulfill({body:await readFile(file),contentType:file.endsWith('.js')?'text/javascript':'application/octet-stream'})
  }
  if(!url.pathname.startsWith('/.netlify/functions/')){url.hostname='127.0.0.1';url.protocol='http:';return route.fulfill({response:await route.fetch({url:url.toString()})})}
  server.push({method:req.method(),path:url.pathname+url.search,body:req.postData()||''})
  const json=(data:unknown)=>route.fulfill({contentType:'application/json',body:JSON.stringify(data)})
  if(url.pathname.endsWith('counseling-session'))return json({user:{id:'synthetic-user',role:'teacher',approved:true,display_name:'합성교사'},students:[value.student],ai:{server:true}})
  if(req.method()==='PUT'){value=req.postDataJSON().case;value.revision++;return json({case:value})}
  return json(url.searchParams.get('id')?{case:value}:{cases:[value]})
 })
 return {server,relay,other}
}
async function recordPdf(page:Page){
 const p=await page.context().newPage()
 await p.setContent(RECORD_HTML);const pdf=await p.pdf({format:'A4',margin:{top:'15mm',bottom:'15mm',left:'15mm',right:'15mm'}});await p.close()
 return pdf
}
async function openTool(page:Page){
 await page.goto('https://counseling.test:5178/counseling/')
 await page.getByRole('button',{name:'학생부 분석',exact:true}).click()
 await expect(page.getByRole('heading',{name:'학생부 PDF 분석',exact:true})).toBeVisible()
}
const RESULT_TEXTS=['공공 자료를 모아 분석하고 한계를 스스로 밝히는 과정','환경 문제를 자료로 설명하려는 관심','발표 준비 일정을 어떻게 세우고 있나요','수질 탐구를 통계로 잇기']

test('teacher analyses a synthetic record: redacted text only goes to the AI relay, results stay in the browser, report prints',async({page})=>{
 test.setTimeout(120000)
 await mkdir(OUT,{recursive:true})
 const api=await setup(page)
 await openTool(page)
 await page.getByLabel('학생부 PDF 파일').setInputFiles({name:'합성학생_학생부.pdf',mimeType:'application/pdf',buffer:await recordPdf(page)})

 // 보낼 글 전체를 보여 주고, 식별 정보가 지워져 있다.
 const sendText=page.getByLabel('AI로 보낼 글 전체')
 await expect(sendText).toBeVisible()
 const before=await sendText.innerText()
 for(const leaked of ['합성학생','090101','합성로','합성고등학교','010-1234-5678','10101','1반 1번','해당 사항 없음'])expect(before,leaked).not.toContain(leaked)
 expect(before).toContain('[인적·학적사항 제외]');expect(before).toContain('[학교폭력 조치상황 제외]');expect(before).toContain('회귀식으로 분석함');expect(before).toContain('박동료')
 await page.screenshot({path:path.join(OUT,'1-check-desktop.png'),fullPage:true})

 // 교사가 직접 다른 학생 이름을 가린다.
 await page.getByLabel('가릴 낱말').fill('박동료')
 await page.getByRole('button',{name:'가리기',exact:true}).click()
 await expect(sendText).not.toContainText('박동료');await expect(sendText).toContainText('[가림]')
 const start=page.getByRole('button',{name:'분석 시작'})
 await expect(start).toBeDisabled()
 await page.getByLabel('보낼 글을 확인했고, 개인정보를 지운 학생부 글이 서버 AI로 전송됨을 확인했습니다.').check()
 const sent=await sendText.innerText()
 const serverBefore=api.server.length
 await start.click()
 await expect(page.getByRole('navigation',{name:'보고서 차례'})).toBeVisible({timeout:30000})

 // AI 요청: 주소·머리글·본문 필드가 정해진 것뿐이고, 본문은 보낸 글의 줄로만 이루어진다.
 expect(api.relay.length).toBe(6)
 const sentLines=new Set(sent.split('\n').map(l=>l.trim()))
 for(const call of api.relay){
  expect(Object.keys(call.body).sort()).toEqual(['label','maxOutputTokens','prompt','schema','systemInstruction','temperature'])
  expect(call.headers.authorization).toBe('Bearer synthetic-session-token')
  const whole=JSON.stringify(call.body)
  for(const leaked of ['합성학생','090101','합성로','합성고등학교','010-1234-5678','10101','박동료'])expect(whole,leaked).not.toContain(leaked)
  for(const t of RESULT_TEXTS)expect(whole,t).not.toContain(t)
  const m=/<학생부>\n([\s\S]*)\n<\/학생부>/.exec(String(call.body.prompt))
  expect(m).not.toBeNull()
  for(const line of m![1]!.split('\n'))if(line.trim())expect(sentLines.has(line.trim()),line).toBe(true)
 }
 // 분석 결과는 학교 서버로 가지 않는다. 외부로 나간 다른 요청도 없다.
 for(const call of api.server.slice(serverBefore))for(const t of RESULT_TEXTS)expect(call.body,call.path).not.toContain(t)
 expect(api.other).toEqual([])

 // 화면: 보고서 순서대로 아홉 절
 const tabs=page.getByRole('navigation',{name:'보고서 차례'}).getByRole('button')
 await expect(tabs).toHaveText(['1한 장 요약','2역량별 상세','3학년별 흐름','4과목별 세특','5비교과 활동','6이수 과목','7진학 정보','8남은 학기 제안','9상담 질문지','10원문 대조'])
 await expect(page.getByText('이 브라우저에 보관됨')).toBeVisible()
 await expect(page.getByRole('button',{name:'전략 초안 가져가기'})).toBeEnabled()
 const report=page.locator('.or-report')
 await expect(report.locator('.rr-matrix').getByRole('row',{name:/탐구력/})).toContainText('두드러짐')
 await expect(report.locator('.rr-matrix').getByRole('row',{name:/나눔과 배려/})).toContainText('양호')
 await expect(report.getByRole('columnheader',{name:'상담에서 먼저 다룰 것'})).toBeVisible()
 const names=['summary','elements','flow','subjects','activities','courses','admissions','plan','questions','verify']
 for(const [i,name] of names.entries()){await tabs.nth(i).click();await page.screenshot({path:path.join(OUT,`2-${i+1}-${name}-desktop.png`),fullPage:true})}
 await tabs.nth(1).click();await expect(report.getByText('3쪽 · 교과학습발달상황').first()).toBeVisible();await expect(report.getByText('원문 대조 필요')).toBeVisible()
 await tabs.nth(6).click();await expect(report.locator('.rr-pick h4').first()).toContainText('경북대학교');await expect(report.getByText('현재 성적과 기록으로 지원을 검토할 수 있는 대학·학과')).toBeVisible()
 await tabs.nth(9).click();await expect(report.getByText('이 문장은 원문에 없는 문장입니다')).toBeVisible()

 // 휴대폰 너비에서도 가로로 넘치지 않는다.
 await page.setViewportSize({width:390,height:844})
 for(const [i,name] of names.entries()){
  await tabs.nth(i).click();await page.screenshot({path:path.join(OUT,`3-${i+1}-${name}-phone.png`),fullPage:true})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),name).toBeLessThanOrEqual(1)
 }
 await page.setViewportSize({width:1280,height:900})

 // 종합 보고서: 새 창에 열리고 A4 PDF로 만들 수 있다.
 const popupPromise=page.waitForEvent('popup')
 await page.getByRole('button',{name:'인쇄·PDF 저장'}).click()
 const popup=await popupPromise
 await expect(popup.getByRole('heading',{name:/대륜고 학생 성장 전략 보고서/})).toBeVisible()
 await expect(popup.getByText('10101 합성학생')).toBeVisible()
 await writeFile(path.join(OUT,'report.pdf'),await popup.pdf({preferCSSPageSize:true,printBackground:true}))
 await writeFile(path.join(OUT,'report.html'),await popup.content())
 await popup.close()

 // 요약판: 다섯 절만 싣고, 진학 정보는 표 한 장으로 줄인다.
 await page.getByLabel('요약판으로 인쇄·저장').check()
 const briefPromise=page.waitForEvent('popup')
 await page.getByRole('button',{name:'인쇄·PDF 저장'}).click()
 const brief=await briefPromise
 await expect(brief.getByRole('heading',{name:/대륜고 학생 성장 전략 보고서 교사 상담용 · 요약판/})).toBeVisible()
 expect(await brief.locator('section.rp-section h2').allInnerTexts()).toEqual(['1한 장 요약','2학년별 흐름','3진학 정보','4남은 학기 제안','5상담 질문지'])
 const briefText=await brief.locator('body').innerText()
 for(const kept of ['경북대학교','현재','보완','석차등급 평균','합격 가능성을 뜻하지 않으며'])expect(briefText,kept).toContain(kept)
 for(const dropped of ['역량별 상세','과목별 세특','이수 과목','지원자격','고교 졸업(예정)','출처: 2028학년도'])expect(briefText,dropped).not.toContain(dropped)
 const briefPdf=await brief.pdf({preferCSSPageSize:true,printBackground:true})
 await writeFile(path.join(OUT,'report-brief.pdf'),briefPdf)
 await brief.close()
 await page.getByLabel('요약판으로 인쇄·저장').uncheck()

 // 학생용 가이드: 이름이 제목에 들어가고, 교사만 볼 절과 진학 정보(기본 꺼짐)는 빠진다.
 const guidePromise=page.waitForEvent('popup')
 await page.getByRole('button',{name:'학생용 가이드 인쇄'}).click()
 const guide=await guidePromise
 await expect(guide.getByRole('heading',{name:'합성학생 학교생활종합 가이드'})).toBeVisible()
 const guideText=await guide.locator('body').innerText()
 for(const kept of ['나의 기록 한눈에','학년별로 달라진 점','과목별로 내가 한 일','남은 학기에 해 볼 일','스스로 답해 볼 질문','먼저 준비할 것','측정 기록을 다시 읽어 봅니다'])expect(guideText,kept).toContain(kept)
 for(const hidden of ['상담에서 먼저 다룰 것','원문 대조','진학 정보','교사 상담용','경북대학교','두드러짐'])expect(guideText,hidden).not.toContain(hidden)
 expect(guideText).not.toMatch(/(?<![A-Za-z])AI(?![A-Za-z])|서버/)
 await writeFile(path.join(OUT,'guide.pdf'),await guide.pdf({preferCSSPageSize:true,printBackground:true}))
 await guide.close()
 await page.getByLabel('평가 요소별 결과 넣기').check();await page.getByLabel('진학 정보 넣기').check()
 const fullPromise=page.waitForEvent('popup')
 await page.getByRole('button',{name:'학생용 가이드 인쇄'}).click()
 const full=await fullPromise
 const fullText=await full.locator('body').innerText()
 for(const kept of ['평가 요소별로 본 내 기록','두드러짐','진학 정보','경북대학교'])expect(fullText,kept).toContain(kept)
 expect(fullText).not.toContain('지금은 권하지 않는')
 await full.close()

 // 내려받기: 보고서 파일과 백업 파일
 const [reportFile]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'보고서 파일 저장'}).click()])
 expect(reportFile.suggestedFilename()).toMatch(/^학생부분석_10101_\d{4}-\d{2}-\d{2}_보고서\.html$/)
 const [backup]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'백업 파일 저장'}).click()])
 expect(backup.suggestedFilename()).toMatch(/_백업\.json$/)
 const backupPath=path.join(OUT,'backup.json');await backup.saveAs(backupPath)
 const backupText=await readFile(backupPath,'utf8')
 expect(backupText).toContain('"format": "daeryun-record-analysis"');expect(backupText).not.toContain('[인적·학적사항 제외]')

 // 새로 고쳐도 이 브라우저에 남아 있고, 삭제하면 사라지며, 백업으로 되살릴 수 있다.
 await openTool(page)
 await expect(page.getByText('이 브라우저에 보관됨')).toBeVisible()
 await page.getByRole('button',{name:'이 분석 삭제'}).click()
 await page.getByRole('alertdialog',{name:'삭제 확인'}).getByRole('button',{name:'삭제',exact:true}).click()
 await expect(page.getByText('이 브라우저에서 분석을 삭제했습니다.')).toBeVisible()
 await expect(page.getByRole('navigation',{name:'보고서 차례'})).toHaveCount(0)
 await page.getByLabel('학생부 분석 백업 파일').setInputFiles(backupPath)
 await expect(page.getByText('백업 파일을 이 브라우저에 불러왔습니다.')).toBeVisible()
 await expect(page.locator('.or-report').locator('.rr-matrix').getByRole('row',{name:/탐구력/})).toContainText('두드러짐')
 expect(api.relay.length).toBe(6)
 for(const call of api.server)for(const t of RESULT_TEXTS)expect(call.body,call.path).not.toContain(t)

 // 다음 단계: 학생부만으로 쓴 전략 초안을 전략 수립으로 가져간다. 학생 기본자료나 상담 입력 없이 아홉 항목이 채워진다.
 // 이미 적어 둔 목표 전공은 그대로 두고(바꿀지 묻는 창은 취소), 빈 여덟 항목만 채운다.
 page.once('dialog',dialog=>void dialog.dismiss())
 await page.getByRole('button',{name:'전략 초안 가져가기'}).click()
 await expect(page.getByText('학생부 분석의 전략 초안으로 8개 항목을 채웠습니다.')).toBeVisible()
 await expect(page.getByLabel('목표 전공',{exact:true})).toHaveValue('환경공학')
 await expect(page.getByRole('navigation',{name:'전략 작업'}).getByRole('button',{name:/전략 수립/})).toHaveClass(/active/)
 await expect(page.getByRole('heading',{name:'학생부 분석을 바탕으로 학습·진로 전략 수립'})).toBeVisible()
 await expect(page.getByLabel('강점',{exact:true})).toHaveValue(/회귀식으로 자료를 분석했습니다/)
 // 가져간 전략은 저장할 때 학교 서버로 가지만, 분석 보고서의 문장은 가지 않는다.
 const before2=api.server.length
 await page.getByRole('button',{name:'저장',exact:true}).click()
 await expect.poll(()=>api.server.slice(before2).some(c=>c.method==='PUT'&&c.body.includes('회귀식으로 자료를 분석했습니다'))).toBe(true)
 for(const call of api.server)for(const t of RESULT_TEXTS)expect(call.body,call.path).not.toContain(t)
})

test('analysis cannot start before the teacher confirms the text to send',async({page})=>{
 const api=await setup(page)
 await openTool(page)
 const p=await page.context().newPage()
 await p.setContent('<!doctype html><html lang="ko"><meta charset="utf-8"><body style="font-family:\'Malgun Gothic\'"><h2>7. 교과학습발달상황</h2><p>공통수학1: 자료를 모아 회귀식으로 분석함. 문의 053-123-4567</p></body></html>')
 const pdf=await p.pdf({format:'A4'});await p.close()
 await page.getByLabel('학생부 PDF 파일').setInputFiles({name:'record.pdf',mimeType:'application/pdf',buffer:pdf})
 const sendText=page.getByLabel('AI로 보낼 글 전체')
 await expect(sendText).toContainText('회귀식으로 분석함')
 await expect(sendText).not.toContainText('053-123-4567')
 await expect(page.getByText(/개인정보가 남아 있어 보낼 수 없습니다/)).toHaveCount(0)
 await expect(page.getByRole('button',{name:'분석 시작'})).toBeDisabled()
 expect(api.relay.length).toBe(0)
})

/** 합성 학생부의 쪽을 그림으로만 담은 PDF. 인쇄해서 만든 PDF나 스캔본처럼 글자 정보가 없다. */
async function imageOnlyPdf(page:Page){
 const browser=page.context().browser()!
 const ctx=await browser.newContext({viewport:{width:794,height:1123},deviceScaleFactor:2.5})
 const p=await ctx.newPage()
 await p.setContent(RECORD_HTML.replace('section{break-after:page}','section{break-after:page;padding:56px;background:#fff}'))
 const shots:string[]=[]
 for(const section of await p.locator('section').all())shots.push((await section.screenshot({type:'png'})).toString('base64'))
 await p.setContent(`<!doctype html><style>@page{size:A4;margin:0}body{margin:0}img{display:block;width:210mm;break-after:page}</style>${shots.map(b=>`<img src="data:image/png;base64,${b}">`).join('')}`)
 const pdf=await p.pdf({preferCSSPageSize:true});await ctx.close()
 return pdf
}

test('a PDF without text (printed or scanned) is read from page images in the browser, with stricter redaction and a notice',async({page})=>{
 test.setTimeout(180000)
 const api=await setup(page)
 await openTool(page)
 await page.getByLabel('학생부 PDF 파일').setInputFiles({name:'scan.pdf',mimeType:'application/pdf',buffer:await imageOnlyPdf(page)})
 const sendText=page.getByLabel('AI로 보낼 글 전체')
 await expect(sendText).toBeVisible({timeout:150000})
 await expect(page.getByText(/그림에서 글자를 읽은 쪽: 1, 2, 3, 4/)).toBeVisible()
 const text=await sendText.innerText()
 expect(text.startsWith('[그림에서 글자를 읽은 쪽이 있습니다')).toBe(true)
 for(const kept of ['회귀식으로 분석함','창의적 체험활동상황','교과학습발달상황','행동특성 및 종합의견','[인적·학적사항 제외]'])expect(text,kept).toContain(kept)
 for(const leaked of ['합성학생','090101','합성로','010-1234-5678','장려상'])expect(text,leaked).not.toContain(leaked)
 await mkdir(OUT,{recursive:true});await writeFile(path.join(OUT,'ocr-sendtext.txt'),text)
 await page.screenshot({path:path.join(OUT,'ocr-check-desktop.png'),fullPage:true})
 // 쪽 그림과 인식한 글은 어디에도 보내지 않았다.
 expect(api.relay.length).toBe(0);expect(api.other).toEqual([])
 for(const call of api.server)expect(call.body,call.path).not.toContain('회귀식')
})

test('a student-written report file is analysed with teacher-entered grades: no name leaves, the source is stated, grades drive admissions',async({page})=>{
 test.setTimeout(120000)
 await mkdir(OUT,{recursive:true})
 const api=await setup(page)
 await openTool(page)
 const self={format:'daeryun-self-report',version:1,savedAt:'2026-12-05T00:00:00.000Z',
  basic:{grade:1,classNo:'1',number:'2',name:'합성학생',major1:'환경공학',major2:'',motive:'하천 청소를 하다가 수질에 관심이 생겼다.'},
  courses:[{grade:1,semester:1,area:'수학',subject:'공통수학1',credits:'4',focus:true},{grade:1,semester:1,area:'과학',subject:'통합과학1',credits:'4',focus:false}],coursePlan:'',courseMissed:'',
  inquiries:[{grade:1,semester:1,subject:'통합과학1',topic:'산성비 실험',motive:'결과가 예상과 달랐다.',did:'합성학생은 용액 농도 조건을 바꿔 다시 측정했다.',result:'오차 원인을 세 가지로 나눴다.',revised:'',output:'보고서',next:''}],
  activities:[{area:'동아리활동',grade:1,name:'환경탐구반',period:'33시간',role:'발표',did:'하천 세 지점의 수질을 측정했다.',learned:'지점마다 값이 다르다.'}],
  books:[{title:'침묵의 봄',subject:'통합과학1',note:'환경 문제를 다시 보게 됐다.'}],
  community:{roles:'',helping:''},reflection:{strengths:['끝까지 해 본다','',''],gaps:['발표 준비','',''],habits:''},plan:{todo:'',ask:''}}
 await page.getByLabel('학생이 쓴 학교생활종합 보고서 파일').setInputFiles({name:'학교생활종합보고서_1학년1반2번.drsr',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(self))})

 await expect(page.getByText(/학생이 쓴 학교생활종합 보고서 · 이수 과목 2개 · 과목별 탐구 1건/)).toBeVisible()
 // 보고서의 학년·반·번호(1-1-2)가 고른 학생의 학번(10101)과 달라 알린다.
 await expect(page.getByText('다른 학생의 보고서일 수 있습니다.')).toBeVisible()
 // 성적: 학생이 적은 과목으로 줄이 미리 만들어져 있고, 표를 붙여 넣으면 채워진다.
 await expect(page.getByLabel('1번째 줄 과목',{exact:true})).toHaveValue('공통수학1')
 await page.getByRole('button',{name:'표 붙여넣기'}).click()
 await page.getByLabel('붙여 넣을 학년').selectOption('1')
 await page.getByLabel('복사한 표').fill(['1\t수학\t공통수학1\t4\t87/88.4\tB\tA(59.9)\t3\t299','\t과학\t통합과학1\t4\t81/81.8\tB\tA(48.2)\t3\t299','\t국어\t공통국어1\t4\t92/86.2\tA\tA(55.2)\t3\t299','\t영어\t공통영어1\t4\t80/79.3\tB\tA(35.8)\t4\t299','\t사회\t통합사회1\t4\t87/79.9\tB\tA(31.1)\t3\t299'].join('\n'))
 await page.getByRole('button',{name:'표 채우기'}).click()
 await expect(page.getByText('1학년 성적 5줄을 채웠습니다.')).toBeVisible()
 await expect(page.getByLabel('1번째 줄 석차등급')).toHaveValue('3')
 await expect(page.getByText(/석차등급 평균 3\.20/)).toBeVisible()
 // 직접 고칠 수도 있다.
 await page.getByLabel('4번째 줄 석차등급').selectOption('3')
 await expect(page.getByText(/석차등급 평균 3\.00/)).toBeVisible()

 const sendText=page.getByLabel('AI로 보낼 글 전체')
 const sent=await sendText.innerText()
 expect(sent.startsWith('[이 글은 학교생활기록부가 아니라 학생이 직접 쓴 학교생활종합 보고서입니다.')).toBe(true)
 for(const kept of ['하천 청소를 하다가','○○○은 용액 농도 조건을 바꿔 다시 측정했다.','성적(담임 입력)','1학년 1학기 | 수학 | 공통수학1 | 학점 4 | 원점수 87 / 과목평균 88.4 | 성취도 B | 석차등급 3 | 수강자수 299','8. 독서활동상황'])expect(sent,kept).toContain(kept)
 for(const leaked of ['합성학생','1반','2번'])expect(sent,leaked).not.toContain(leaked)
 await page.screenshot({path:path.join(OUT,'self-check-desktop.png'),fullPage:true})

 await page.getByLabel('보낼 글을 확인했고, 개인정보를 지운 보고서 글이 서버 AI로 전송됨을 확인했습니다.').check()
 await page.getByRole('button',{name:'분석 시작'}).click()
 await expect(page.getByRole('navigation',{name:'보고서 차례'})).toBeVisible({timeout:30000})
 expect(api.relay.length).toBeGreaterThan(2)
 for(const call of api.relay){
  const whole=JSON.stringify(call.body)
  expect(whole).not.toContain('합성학생')
  expect(String(call.body.prompt)).toContain('학생이 직접 쓴 학교생활종합 보고서입니다')
 }
 expect(api.other).toEqual([])
 for(const call of api.server)expect(call.body,call.path).not.toContain('용액 농도')

 // 화면과 인쇄물에 자료의 성격을 밝히고, 세특 대신 과목별 탐구라고 부른다.
 await expect(page.getByText('학생이 직접 쓴 학교생활종합 보고서와 담임이 입력한 성적을 바탕으로 정리했습니다.',{exact:false}).first()).toBeVisible()
 const tabs=page.getByRole('navigation',{name:'보고서 차례'}).getByRole('button')
 await expect(tabs.filter({hasText:'과목별 탐구'})).toHaveCount(1)
 // 진학 정보: 담임이 넣은 석차등급 평균(3.00)으로 견주어, AI가 고른 대학은 참고로만 남는다.
 await tabs.filter({hasText:'진학 정보'}).click()
 await expect(page.getByText(/석차등급 평균 3\.00 \(5등급제, 석차등급이 적힌 5과목/)).toBeVisible()
 await expect(page.getByText(/지금 성적으로는 권하기 어렵습니다/)).toBeVisible()
 await expect(page.getByText('기록은 맞지만 성적 차이가 커서 지금은 권하지 않는 대학·학과(참고)')).toBeVisible()
 await page.screenshot({path:path.join(OUT,'self-admissions-desktop.png'),fullPage:true})
 const popupPromise=page.waitForEvent('popup')
 await page.getByRole('button',{name:'인쇄·PDF 저장'}).click()
 const popup=await popupPromise
 await expect(popup.getByText('학생이 직접 쓴 학교생활종합 보고서와 담임이 입력한 성적을 바탕으로 정리했습니다.',{exact:false}).first()).toBeVisible()
 await popup.close()
})
