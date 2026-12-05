import test from 'node:test'
import assert from 'node:assert/strict'
import {emptySelfReport} from '../src/lib/selfReport'
import {SELF_NOTE,differsFromStudent,selfReportToPages} from '../src/lib/selfAnalysis'
import {emptyGradeRow,gradeLevelOf,gradesToLines,hasNineLevelRank,mergeGradeRows,parsePastedGrades,rowsFromCourses} from '../src/lib/gradeTable'
import {findLeaks,prepareForAi,segmentRecord} from '../src/lib/onlineRecord'
import {planParts} from '../src/lib/recordAnalysis'
import {normalizeAdvice,withGrade,UNIVERSITIES} from '../src/lib/admissionAdvice'

const report=()=>{
 const r=emptySelfReport()
 r.basic={grade:2,classNo:'1',number:'15',name:'홍길동',major1:'기계공학',major2:'',motive:'담임 선생님의 권유로 노트북을 분해해 본 뒤 관심이 생겼다.'}
 r.courses=[{grade:1,semester:1,area:'수학',subject:'공통수학1',credits:'4',focus:true},{grade:2,semester:1,area:'과학',subject:'물리학',credits:'3',focus:false}]
 r.inquiries=[{grade:2,semester:1,subject:'물리학',topic:'회생 제동',motive:'멈출 때 에너지가 어디로 가는지 궁금했다.',did:'홍길동은 모형 자동차로 감속 구간의 전류를 쟀다.',result:'전류가 반대로 흘렀다.',revised:'',output:'보고서',next:''}]
 r.activities=[{area:'동아리활동',grade:2,name:'공학 동아리',period:'17시간',role:'부장',did:'방열 실험을 설계했다.',learned:'조건을 하나씩 바꿔야 한다.'}]
 r.books=[{title:'공학이란 무엇인가',subject:'물리학',note:'여러 분야가 이어진다.'}]
 r.reflection={strengths:['끝까지 해 본다','',''],gaps:['영어','',''],habits:''}
 return r
}
const NEIS='1\t국어\t공통국어1\t4\t92/86.2\tA\tA(55.2) B(26.4) C(7.0) D(5.0) E(6.4)\t3\t299\n\t수학\t공통수학1\t4\t87/88.4\tB\tA(59.9) B(28.4)\t4\t299\n\t영어\t공통영어1\t4\t80/79.3\tB\tA(35.8)\t3\t299\n2\t국어\t공통국어2\t4\t80/80.9\tB\tA(33.9)\t3\t295\n\t과학\t통합과학2\t4\t85/81.0\tB\tA(35.6)\t3\t295\n이수학점 합계\t52\n\t체육\t체육1\t2\tB'

test('pasted grade tables are read by cell shape, with blank semester cells following the row above',()=>{
 const {rows,skipped}=parsePastedGrades(NEIS,1)
 assert.equal(rows.length,6);assert.equal(skipped,1)
 assert.deepEqual(rows[0],{grade:1,semester:1,area:'국어',subject:'공통국어1',credits:'4',score:'92',average:'86.2',achievement:'A',rank:'3',students:'299'})
 assert.deepEqual([rows[1]!.semester,rows[1]!.subject,rows[1]!.rank],[1,'공통수학1','4'])
 assert.deepEqual([rows[3]!.semester,rows[3]!.subject],[2,'공통국어2'])
 assert.deepEqual([rows[5]!.subject,rows[5]!.credits,rows[5]!.achievement,rows[5]!.rank],['체육1','2','B',''])
})

test('a header row maps columns by name, including separate score and average columns',()=>{
 const {rows}=parsePastedGrades('학기\t과목\t단위수\t원점수\t과목평균\t성취도\t석차등급\n1\t대수\t3\t76\t76.2\tC\t3\n2\t화학\t3\t80\t75.1\tb\t9',2)
 assert.deepEqual(rows.map(r=>[r.grade,r.semester,r.subject,r.credits,r.score,r.average,r.achievement,r.rank]),[[2,1,'대수','3','76','76.2','C','3'],[2,2,'화학','3','80','75.1','B','9']])
 assert.equal(hasNineLevelRank(rows),true)
 assert.equal(parsePastedGrades('아무 글이나 붙임\n표가 아님',1).rows.length,0)
})

test('pasted rows fill the rows prepared from the student’s courses and the average is credit-weighted',()=>{
 const base=rowsFromCourses(report().courses)
 const merged=mergeGradeRows(base,parsePastedGrades(NEIS,1).rows)
 assert.equal(merged.filter(r=>r.subject==='공통수학1').length,1)
 assert.equal(merged.find(r=>r.subject==='공통수학1')!.rank,'4')
 assert.equal(merged.find(r=>r.subject==='물리학')!.rank,'')
 const level=gradeLevelOf(merged)!
 assert.equal(level.count,5);assert.equal(level.average,3.2);assert.equal(level.scale,5)
 assert.equal(gradeLevelOf([emptyGradeRow()]),null)
 assert.equal(gradesToLines(merged)[0],'1학년 1학기 | 수학 | 공통수학1 | 학점 4 | 원점수 87 / 과목평균 88.4 | 성취도 B | 석차등급 4 | 수강자수 299')
})

test('the analysis text carries no name, class or number, keeps the first page, and splits like a record',()=>{
 const r=report(),pages=selfReportToPages(r,parsePastedGrades(NEIS,1).rows)
 assert.equal(pages.length,4)
 const joined=pages.join('\n')
 assert.doesNotMatch(joined,/1반|15번/);assert.match(joined,/홍길동은 모형 자동차로/)
 const known={name:'안00',studentNumber:'20115',aliases:[r.basic.name]}
 const out=prepareForAi(pages,known,[],{keepPreamble:true})
 assert.doesNotMatch(out.text,/홍길동/);assert.match(out.text,/권유로 노트북을 분해/);assert.doesNotMatch(out.text,/학적 표 제외/)
 assert.deepEqual(findLeaks(out.text,known),[])
 // 같은 글을 keepPreamble 없이 넣으면 '담임'이 든 첫 조각이 학적 표로 오인되어 빠진다.
 assert.match(prepareForAi(pages,known).text,/학적 표 제외/)
 assert.deepEqual(segmentRecord(out.text).map(s=>s.key),['other','creative','subjects','reading'])
 const text=SELF_NOTE+'\n'+out.text
 assert.ok(planParts(text).some(p=>p.kind==='admissions')&&planParts(text).some(p=>p.kind==='strategy'))
 // 나누어 보내는 모든 부분이 '학생이 직접 쓴 글'이라는 안내로 시작한다.
 assert.ok(planParts(text).length>=5)
 for(const part of planParts(text))assert.ok(part.text.startsWith(SELF_NOTE),part.id)
 assert.match(text,/성적\(담임 입력\)\n1학년 1학기 \| 국어 \| 공통국어1/)
 assert.match(selfReportToPages(emptySelfReport()).join('\n'),/성적은 입력되지 않았습니다/)
})

test('differsFromStudent compares only when both sides are known',()=>{
 assert.equal(differsFromStudent(report(),'20115'),false);assert.equal(differsFromStudent(report(),'20116'),true)
 assert.equal(differsFromStudent(report(),''),false);assert.equal(differsFromStudent(emptySelfReport(),'20115'),false)
})

test('teacher-entered grades override the level used for admissions and only lower tiers',()=>{
 const route=(id:string)=>UNIVERSITIES.find(u=>u.id===id)!.routes[0]!.id
 const advice=normalizeAdvice({interest:'',picks:[{university:'knu',route:route('knu'),field:'mechanical',unit:'',tier:'보완',fit:'방열 실험',prepare:'',check:''},{university:'yu',route:route('yu'),field:'mechanical',unit:'',tier:'현재',fit:'방열 실험',prepare:'',check:''}],cautions:[]})
 const strong=withGrade(advice,{average:1.2,count:10,scale:5})
 assert.deepEqual(Object.fromEntries(strong.picks.map(p=>[p.university,p.tier])),{yu:'now',knu:'effort'})
 const weak=withGrade(advice,{average:3.2,count:10,scale:5})
 assert.deepEqual(weak.picks.map(p=>p.tier),['far','far']);assert.equal(weak.grade!.average,3.2)
 assert.equal(withGrade(advice,null).grade,null)
})
