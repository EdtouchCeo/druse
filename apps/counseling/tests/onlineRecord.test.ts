import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareForAi,normalizeAnalysis,analyzeRecord,joinTextItems,ANALYSIS_SCHEMA,RELAY_URL} from '../src/lib/onlineRecord'

const pages=[
 '1. 인적·학적사항\n학생정보 성명: 김합성 성별: 남 주민등록번호: 090101-3******\n주소: 대구광역시 수성구 합성로 1\n가족상황 부 성명: 김부모\n2. 출결상황\n1학년 결석 0',
 '6. 교과학습발달상황\n수학: 미세먼지 농도와 풍속의 관계를 회귀식으로 분석함.\n김합성 학생은 질문이 생기면 자료를 찾음. 연락처 010-1234-5678 mail a.b@test.kr\n1학년 3반 12번 10101',
]

test('prepareForAi removes identity section and personal identifiers',()=>{
 const out=prepareForAi(pages,{name:'김합성',studentNumber:'10101'})
 for(const leaked of ['김합성','090101','합성로','김부모','010-1234-5678','a.b@test.kr','10101','3반 12번'])assert.ok(!out.text.includes(leaked),leaked)
 assert.match(out.text,/\[인적·학적사항 제외\]/)
 assert.match(out.text,/2\. 출결상황/)
 assert.match(out.text,/회귀식으로 분석함/)
 assert.ok(out.removed.some(r=>r.label==='학생 이름'))
 assert.equal(out.truncated,false)
})

test('prepareForAi masks names split by spaces and still works without known identity',()=>{
 assert.ok(!prepareForAi(['김 합 성 학생은 성실함'],{name:'김합성'}).text.includes('김 합 성'))
 const plain=prepareForAi(['성명: 홍길동\n주민등록번호 080202-4123456'])
 assert.ok(!plain.text.includes('홍길동'));assert.ok(!plain.text.includes('4123456'))
})

test('normalizeAnalysis keeps only valid fields and flags quotes missing from the source',()=>{
 const source=prepareForAi(pages,{name:'김합성'}).text
 const a=normalizeAnalysis({summary:' 요약 ',competencies:{academic:{level:'두드러짐',comment:'좋음',evidence:['미세먼지 농도와 풍속의 관계를 회귀식으로 분석함','지어낸 문장입니다']},career:{level:'이상한값',comment:'',evidence:'x'}},strengths:[{title:'탐구력',detail:'d',evidence:[]},{title:''}],improvements:[],areas:null,suggestions:[],questions:['질문',3],cautions:[]},source)
 assert.equal(a.summary,'요약')
 assert.deepEqual(a.competencies.academic.evidence.map(q=>q.verified),[true,false])
 assert.equal(a.competencies.career.level,'근거 부족')
 assert.equal(a.competencies.community.level,'근거 부족')
 assert.equal(a.strengths.length,1)
 assert.deepEqual(a.areas,[]);assert.deepEqual(a.questions,['질문'])
 assert.throws(()=>normalizeAnalysis({},source),/분석 결과/)
})

test('joinTextItems breaks lines on EOL and y changes',()=>{
 assert.equal(joinTextItems([{str:'가',transform:[0,0,0,0,0,100]},{str:'나',transform:[0,0,0,0,0,100],hasEOL:true},{str:'다',transform:[0,0,0,0,0,80]},{str:'라',transform:[0,0,0,0,0,60]}]),'가나\n다\n라')
})

const fakeAuth=(tokens:string[])=>{let i=0;const calls:unknown[]=[];return {calls,token:async(force=false,rejected?:string)=>{calls.push([force,rejected]);return tokens[Math.min(i++,tokens.length-1)]!}}}
const ok=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})

test('analyzeRecord sends only prepared text, schema and teacher token to the relay',async()=>{
 const seen:{url:string;init:RequestInit}[]=[]
 const result=await analyzeRecord('[1쪽]\n수학: 회귀식으로 분석함',{grade:2,targetMajor:'환경공학'},{auth:fakeAuth(['tok']),fetchImpl:async(url,init)=>{seen.push({url:String(url),init:init!});return ok({text:'```json\n'+JSON.stringify({summary:'요약',competencies:{},strengths:[{title:'t',detail:'d',evidence:['회귀식으로 분석함']}],improvements:[],areas:[],suggestions:[],questions:[],cautions:[]})+'\n```'})}})
 assert.equal(seen.length,1);assert.equal(seen[0]!.url,RELAY_URL)
 const headers=seen[0]!.init.headers as Record<string,string>
 assert.equal(headers.Authorization,'Bearer tok');assert.equal(headers['x-auth-site'],'daeryun')
 const body=JSON.parse(String(seen[0]!.init.body))
 assert.deepEqual(Object.keys(body).sort(),['label','maxOutputTokens','prompt','schema','systemInstruction','temperature'])
 assert.deepEqual(body.schema,ANALYSIS_SCHEMA)
 assert.match(body.prompt,/고등학교 2학년/);assert.match(body.prompt,/환경공학/)
 assert.equal(result.strengths[0]!.evidence[0]!.verified,true)
})

test('analyzeRecord refreshes once on 401 and maps server errors',async()=>{
 const auth=fakeAuth(['old','new']);let n=0
 await analyzeRecord('본문',{},{auth,fetchImpl:async(_u,init)=>{n++;const h=init!.headers as Record<string,string>;return h.Authorization==='Bearer old'?ok({code:'AUTH_REQUIRED'},401):ok({text:JSON.stringify({summary:'s',competencies:{},strengths:[],improvements:[],areas:[],suggestions:[],questions:[],cautions:[]})})}})
 assert.equal(n,2);assert.deepEqual(auth.calls[1],[true,'old'])
 await assert.rejects(analyzeRecord('본문',{},{auth:fakeAuth(['t']),fetchImpl:async()=>ok({code:'EDUCATOR_ONLY',error:'x'},403)}),/승인된 교사/)
 await assert.rejects(analyzeRecord('본문',{},{auth:fakeAuth(['t']),fetchImpl:async()=>ok({},429)}),/이용자가 많아/)
 await assert.rejects(analyzeRecord('본문',{},{auth:fakeAuth(['t']),fetchImpl:async()=>ok({text:'not json'})}),/읽지 못했습니다/)
 await assert.rejects(analyzeRecord('본문',{},{auth:fakeAuth(['t']),fetchImpl:async()=>{throw new TypeError('fail')}}),/연결하지 못했습니다/)
})
