import test from 'node:test'
import assert from 'node:assert/strict'
import {gradeCeiling,gradeLevel,isAdmissionAdvice,normalizeAdvice,UNIVERSITIES} from '../src/lib/admissionAdvice'
import {factsFor} from '../src/lib/recordReport'
import {detectNames,findLeaks,isFullName,prepareForAi} from '../src/lib/onlineRecord'

const rows=(ranks:number[])=>ranks.map((rank,i)=>({subject:`과목${i}`,credits:i%2?3:4,rank}))
const route=(id:string)=>UNIVERSITIES.find(u=>u.id===id)!.routes[0]!.id
const pick=(university:string,tier='현재')=>({university,route:route(university),field:'mechanical',unit:'',tier,fit:'방열 실험 기록이 있습니다.',prepare:'',check:''})

test('gradeLevel weights ranks by credits and needs at least five subjects',()=>{
 assert.equal(gradeLevel(rows([3,3,3])),null)
 assert.deepEqual(gradeLevel([{subject:'a',credits:4,rank:1},{subject:'b',credits:4,rank:1},{subject:'c',credits:2,rank:2},{subject:'d',credits:2,rank:2},{subject:'e',credits:4,rank:3},{subject:'f',credits:0,rank:'·'}]),{average:1.75,count:5,scale:5})
 assert.equal(gradeLevel(rows([2,3,4,5,6,7]))!.scale,9)
})

test('a student averaging around grade 3 is not advised to apply to the most selective universities',()=>{
 const advice=normalizeAdvice({grades:rows([3,4,3,3,3,3,2,3,4,3,3,3,3,3]),interest:'기계공학',picks:[pick('yu'),pick('cau'),pick('knu','보완'),pick('kaist','보완')],cautions:[]})
 assert.ok(advice.grade&&advice.grade.average>2.9&&advice.grade.average<3.2)
 assert.deepEqual(advice.picks.map(p=>p.tier),['far','far','far','far'])
 assert.ok(isAdmissionAdvice(advice))
})

test('grade limits lower a pick but never raise it, and nothing is filtered when grades are unknown or on the nine-level scale',()=>{
 const strong=normalizeAdvice({grades:rows([1,1,1,2,1,1]),interest:'',picks:[pick('yu'),pick('knu','보완')],cautions:[]})
 assert.deepEqual(strong.picks.map(p=>[p.university,p.tier]),[['yu','now'],['knu','effort']])
 const mid=normalizeAdvice({grades:rows([2,2,1,2,2,2]),interest:'',picks:[pick('yu'),pick('cau'),pick('knu')],cautions:[]})
 assert.deepEqual(Object.fromEntries(mid.picks.map(p=>[p.university,p.tier])),{yu:'far',cau:'effort',knu:'now'})
 const unknown=normalizeAdvice({interest:'',picks:[pick('yu')],cautions:[]})
 assert.equal(unknown.grade,null);assert.equal(unknown.picks[0]!.tier,'now')
 assert.equal(gradeCeiling('yu',{average:4.2,count:20,scale:9}),null)
})

test('factsFor keeps only the lines of the plan that concern the recommended field',()=>{
 const yu=UNIVERSITIES.find(u=>u.id==='yu')!
 const kept=factsFor(yu.courses,'mechanical').join('\n')
 assert.match(kept,/기계/);assert.doesNotMatch(kept,/^의학:/m);assert.doesNotMatch(kept,/^치의:/m);assert.doesNotMatch(kept,/^인문·통합/m)
 assert.deepEqual(factsFor(yu.courses,'undecided'),yu.courses)
 const lines=['1단계 · 서류: 100','1단계 · 배수별 모집단위 · 3: 간호학과, 예술공학부','1단계 · 배수별 모집단위 · 6: 국어국문학부, 화학공학과, 기계공학부, 전자전기공학부']
 assert.deepEqual(factsFor(lines,'mechanical'),['1단계 · 서류: 100','1단계 · 배수별 모집단위 · 6: 기계공학부'])
})

test('names found in the record are masked even when the counseling case holds no usable name',()=>{
 const pages=['1. 인적·학적사항\n성명 : 홍길동 성별 : 남\n담임성명 : 박담임\n2. 출결상황\n개근\n반 1 번호 15 성명 홍길동','7. 교과학습발달상황\n홍길동 학생은 회귀식으로 분석함. 길동이는 발표를 맡음.']
 assert.deepEqual(detectNames(pages),['홍길동'])
 assert.equal(isFullName('안00'),false);assert.equal(isFullName('홍길동'),true)
 const blind=prepareForAi(pages,{name:'안00',studentNumber:'20101'})
 assert.match(blind.text,/홍길동 학생은/)
 const known={name:'안00',studentNumber:'20101',aliases:detectNames(pages)}
 const out=prepareForAi(pages,known)
 assert.doesNotMatch(out.text,/홍길동|길동이는/);assert.match(out.text,/회귀식으로 분석함/)
 assert.deepEqual(findLeaks(out.text,known),[])
 assert.equal(findLeaks('홍길동 학생은',known)[0]!.label,'학생 이름')
})
