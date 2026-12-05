import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareForAi,findLeaks,segmentRecord,callRelay,joinTextItems,RELAY_URL} from '../src/lib/onlineRecord'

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

test('prepareForAi drops the awards and school violence sections and masks school, birth date, given name and teacher-chosen words',()=>{
 const out=prepareForAi([
  '2. 출결상황\n개근 합성고등학교장\n생년월일: 2009. 1. 1.\n담임 성명: 이담임\n3. 수상경력\n교내 탐구대회 장려상',
  '5. 학교폭력 조치상황 관리\n제1호 서면사과 조치 내용\n6. 창의적 체험활동상황\n합성이는 모둠에서 박동료와 실험을 설계함. 합성 학생은 발표를 맡음.',
 ],{name:'김합성',extra:['박동료']})
 for(const leaked of ['합성고등학교','2009. 1. 1','이담임','장려상','서면사과','합성이는','합성 학생','박동료'])assert.ok(!out.text.includes(leaked),leaked)
 assert.match(out.text,/\[수상경력 제외\]/);assert.match(out.text,/\[학교폭력 조치상황 제외\]/)
 assert.match(out.text,/\[학교\]장/);assert.match(out.text,/\[가림\]와 실험을 설계함/)
 assert.match(out.text,/\[2쪽\]/)
 assert.ok(out.removed.some(r=>r.label==='직접 가린 낱말'))
})

test('findLeaks reports identifiers that are still in the text',()=>{
 assert.deepEqual(findLeaks('수학: 회귀식으로 분석함',{name:'김합성',studentNumber:'10101'}),[])
 const leaks=findLeaks('김합성 10101 010-1234-5678 a@b.kr 090101-3123456',{name:'김합성',studentNumber:'10101'})
 assert.deepEqual(leaks.map(l=>l.label).sort(),['전자우편','전화번호','주민등록번호','학번','학생 이름'])
 assert.deepEqual(findLeaks(prepareForAi(pages,{name:'김합성',studentNumber:'10101'}).text,{name:'김합성',studentNumber:'10101'}),[])
})

test('segmentRecord splits by numbered headings and keeps page marks',()=>{
 const segs=segmentRecord('[1쪽]\n2. 출결상황\n결석 0\n[2쪽]\n7. 교과학습발달상황\n수학\n8. 독서활동상황\n책')
 assert.deepEqual(segs.map(s=>[s.key,s.startPage]),[['other',1],['attendance',1],['subjects',2],['reading',2]])
})

test('joinTextItems breaks lines on EOL and y changes',()=>{
 assert.equal(joinTextItems([{str:'가',transform:[0,0,0,0,0,100]},{str:'나',transform:[0,0,0,0,0,100],hasEOL:true},{str:'다',transform:[0,0,0,0,0,80]},{str:'라',transform:[0,0,0,0,0,60]}]),'가나\n다\n라')
})

const fakeAuth=(tokens:string[])=>{let i=0;const calls:unknown[]=[];return {calls,token:async(force=false,rejected?:string)=>{calls.push([force,rejected]);return tokens[Math.min(i++,tokens.length-1)]!}}}
const ok=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})
const req={prompt:'본문',systemInstruction:'지시',schema:{type:'object'},maxOutputTokens:100,label:'counseling-record-analysis'}

test('callRelay sends only the six request fields and the teacher token to the relay',async()=>{
 const seen:{url:string;init:RequestInit}[]=[]
 const result=await callRelay(req,{auth:fakeAuth(['tok']),fetchImpl:async(url,init)=>{seen.push({url:String(url),init:init!});return ok({text:'```json\n{"a":1}\n```'})}})
 assert.deepEqual(result,{a:1})
 assert.equal(seen.length,1);assert.equal(seen[0]!.url,RELAY_URL)
 const headers=seen[0]!.init.headers as Record<string,string>
 assert.deepEqual(Object.keys(headers).sort(),['Authorization','Content-Type','x-auth-site'])
 assert.equal(headers.Authorization,'Bearer tok');assert.equal(headers['x-auth-site'],'daeryun')
 assert.deepEqual(JSON.parse(String(seen[0]!.init.body)),{...req,temperature:0.2})
})

test('callRelay refreshes once on 401 and maps server errors',async()=>{
 const auth=fakeAuth(['old','new']);let n=0
 await callRelay(req,{auth,fetchImpl:async(_u,init)=>{n++;const h=init!.headers as Record<string,string>;return h.Authorization==='Bearer old'?ok({code:'AUTH_REQUIRED'},401):ok({text:'{}'})}})
 assert.equal(n,2);assert.deepEqual(auth.calls[1],[true,'old'])
 await assert.rejects(callRelay(req,{auth:fakeAuth(['t']),fetchImpl:async()=>ok({code:'EDUCATOR_ONLY',error:'x'},403)}),/승인된 교사/)
 await assert.rejects(callRelay(req,{auth:fakeAuth(['t']),fetchImpl:async()=>ok({},429)}),/이용자가 많아/)
 await assert.rejects(callRelay(req,{auth:fakeAuth(['t']),fetchImpl:async()=>ok({text:'not json'})}),/읽지 못했습니다/)
 await assert.rejects(callRelay(req,{auth:fakeAuth(['t']),fetchImpl:async()=>{throw new TypeError('fail')}}),/연결하지 못했습니다/)
})

test('prepareForAi drops the class table before the first heading, page footers and print stamps',()=>{
 const out=prepareForAi([
  '학교생활세부사항기록부(학교생활기록부Ⅱ)\n졸업 대장 번호\n구분 학과 반 번호 담임성명\n1 4 12 박담임\n2 1 15 최담임\n1. 인적·학적사항\n성명 : 김합성 성별 : 남\n2. 출결상황\n1 191 개근\n합성고등학교 2026년 12월 5일 1 / 12 반 1 번호 15 성명 김합성\n합성고등학교/2026.12.05 09:12/10.0.***.197/정출력',
  '7. 교과학습발달상황\n공통수학1: 회귀식으로 분석함.\n합성고등학교 2026년 12월 5일 2 / 12 반 1 번호 15 성명 김합성\n합성고등학교/2026.12.05 09:12/10.0.***.197/정출력',
 ],{name:'김합성'})
 for(const leaked of ['박담임','최담임','김합성','정출력','10.0.','번호 15'])assert.ok(!out.text.includes(leaked),leaked)
 assert.match(out.text,/\[학적 표 제외\]/);assert.match(out.text,/개근/);assert.match(out.text,/회귀식으로 분석함/)
 assert.ok(!out.text.startsWith('[그림에서'))
})

test('prepareForAi is stricter for pages read from images: misread headings, ID lines and near-miss names',()=>{
 // 글자 인식 결과를 흉내 낸 글. 제목의 가운뎃점이 '-'로, 주민등록번호의 숫자가 글자로, 이름의 한 글자가 다르게 읽혔다.
 const out=prepareForAi([
  '구분 학과 반 번호 담임성명\n1 4 12 박담임\n1, 인적-학적사항\n성명 : 김합성 성별 : 남 주민등록번호 : 09O1O1-3l23456\n주소 : 대구광역시 수성구 합성로 1\n2. 출결상황\n개근',
  '9. 행동특성 및 종합의견\n김합선은 맡은 일을 끝까지 해냄. 검합성 학생은 질문에 차분히 답함. 속도합성 실험을 설계함.',
 ],{name:'김합성'},[1,2])
 for(const leaked of ['박담임','김합성','09O1O1','합성로','김합선','검합성'])assert.ok(!out.text.includes(leaked),leaked)
 assert.match(out.text,/속도합성 실험/)
 assert.match(out.text,/^\[그림에서 글자를 읽은 쪽이 있습니다/)
 assert.ok(out.removed.some(r=>r.label==='학생 이름(비슷하게 읽힌 것)'))
 // 인적사항 제목이 아예 읽히지 않아도 학적 표와 함께 빠진다.
 const lost=prepareForAi(['구분 학과 반 번호 담임성명\n1 4 12 박담임\n성명 : 김합성 주민등록번호 : 090101-3123456\n2. 출결상황\n개근'],{name:'김합성'},[1])
 for(const leaked of ['박담임','김합성','090101'])assert.ok(!lost.text.includes(leaked),leaked)
 assert.match(lost.text,/개근/)
})
