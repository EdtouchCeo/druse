import test from 'node:test'
import assert from 'node:assert/strict'
import {LIMITS,MAX_ROWS,SELF_REPORT_FORMAT,SelfReportError,emptySelfReport,normalizeSelfReport,parseSelfReportFile,selfReportFileName,selfReportPrintHtml,selfReportProgress,toSelfReportFile} from '../src/lib/selfReport'

const filled=()=>{
 const r=emptySelfReport()
 r.basic={grade:2,classNo:'1',number:'15',name:'합성학생',major1:'기계공학',major2:'',motive:'노트북을 분해하다가 관심이 생김'}
 r.courses=[{grade:1,semester:1,area:'수학',subject:'공통수학1',credits:'4',focus:true},{grade:2,semester:1,area:'과학',subject:'물리학',credits:'3',focus:false},{grade:2,semester:1,area:'수학',subject:'대수',credits:'3',focus:false}]
 r.inquiries=[{grade:2,semester:1,subject:'물리학',topic:'회생 제동',motive:'전기차가 멈출 때 에너지가 어디로 가는지 궁금했다',did:'자료를 찾고 <모형>으로 실험했다',result:'전류가 반대로 흐른다',revised:'',output:'보고서',next:''}]
 r.activities=[{area:'동아리활동',grade:2,name:'공학 동아리',period:'17시간',role:'부장',did:'방열 실험을 설계했다',learned:'조건을 하나씩 바꿔야 한다'}]
 r.books=[{title:'공학이란 무엇인가',subject:'물리학',note:'여러 분야가 이어진다'}]
 r.community={roles:'방송부',helping:''};r.reflection={strengths:['끝까지 한다','',''],gaps:['영어','',''],habits:''};r.plan={todo:'재실험',ask:''}
 return r
}

test('a saved file reads back unchanged and carries the format and version',()=>{
 const file=toSelfReportFile(filled(),new Date('2026-12-05T01:00:00Z'))
 const raw=JSON.parse(file)
 assert.equal(raw.format,SELF_REPORT_FORMAT);assert.equal(raw.version,1);assert.equal(raw.savedAt,'2026-12-05T01:00:00.000Z')
 const back=parseSelfReportFile(file)
 assert.deepEqual({...back,savedAt:''},{...normalizeSelfReport(filled()),savedAt:''})
 assert.equal(selfReportFileName(back),'학교생활종합보고서_2학년1반15번.drsr')
 assert.ok(!selfReportFileName(back).includes('합성학생'))
 assert.equal(selfReportFileName(emptySelfReport()),'학교생활종합보고서.drsr')
})

test('normalizeSelfReport cuts overlong text, drops empty rows and rejects unknown choices',()=>{
 const r=normalizeSelfReport({basic:{grade:7,name:' 합성 ',motive:'가'.repeat(900)},courses:[{subject:''},{subject:'대수',grade:9,semester:5,focus:'yes'},...Array.from({length:200},()=>({subject:'과목'}))],inquiries:[{},{subject:'화학',did:'나'.repeat(2000),output:'없는 값'}],activities:[{area:'수상',name:'활동'}],books:[{note:'제목 없음'}],reflection:{strengths:['a','b','c','d'],gaps:'x'},extra:'무시'})
 assert.equal(r.basic.grade,null);assert.equal(r.basic.name,'합성');assert.equal(r.basic.motive.length,LIMITS.motive)
 assert.equal(r.courses.length,MAX_ROWS.courses);assert.deepEqual([r.courses[0]!.grade,r.courses[0]!.semester,r.courses[0]!.focus],[1,1,false])
 assert.equal(r.inquiries.length,1);assert.equal(r.inquiries[0]!.did.length,LIMITS.inquiryDid);assert.equal(r.inquiries[0]!.output,'')
 assert.equal(r.activities[0]!.area,'자율·자치활동');assert.equal(r.books.length,0)
 assert.deepEqual(r.reflection.strengths,['a','b','c']);assert.deepEqual(r.reflection.gaps,['','',''])
 assert.ok(!('extra' in r))
})

test('parseSelfReportFile explains files that are not this form or come from a newer form',()=>{
 for(const bad of ['%PDF-1.7','{"format":"other"}','[]','null'])assert.throws(()=>parseSelfReportFile(bad),SelfReportError)
 assert.throws(()=>parseSelfReportFile(JSON.stringify({format:SELF_REPORT_FORMAT,version:99})),/더 새로운 양식/)
})

test('progress follows what the student has written',()=>{
 assert.equal(selfReportProgress(emptySelfReport()).filter(p=>p.done).length,0)
 const p=selfReportProgress(filled())
 assert.deepEqual(p.map(x=>x.done),[true,true,true,true,true,true,true,true])
 assert.equal(p.length,8)
})

test('the print document escapes what the student typed and loads nothing from outside',()=>{
 const html=selfReportPrintHtml(filled())
 assert.match(html,/학교생활종합 보고서/);assert.match(html,/2학년 1반 15번 합성학생/);assert.match(html,/&lt;모형&gt;/)
 assert.doesNotMatch(html,/<모형>/);assert.doesNotMatch(html,/https?:\/\//);assert.doesNotMatch(html,/<script/)
 assert.match(selfReportPrintHtml(emptySelfReport()),/적은 내용이 없습니다/)
})
