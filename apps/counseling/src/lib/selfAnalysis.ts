/*
 * 학생이 쓴 학교생활종합 보고서를 분석용 글로 바꾼다.
 *
 * 처리 경계
 * - 이름·반·번호는 글에 싣지 않는다. 본문에 학생이 적은 이름은 학생부와 같은 가림 단계(prepareForAi)에서 지운다.
 * - 학생부 분석과 같은 흐름을 그대로 쓰도록, 학생부의 대항목 제목(창의적 체험활동상황, 교과학습발달상황, 독서활동상황) 아래에 내용을 놓는다.
 * - 학생이 쓴 글은 기록이 아니라 본인의 진술이다. 글 첫머리의 안내(SELF_NOTE)로 그 점을 밝혀, 교사가 확인한 사실처럼 쓰지 않게 한다.
 */
import {normalizeSelfReport,type SelfReport} from './selfReport'
import {gradesToLines,type GradeRow} from './gradeTable'

export const SELF_NOTE='[이 글은 학교생활기록부가 아니라 학생이 직접 쓴 학교생활종합 보고서입니다. 성적만 담임이 입력했습니다. 학생 본인이 쓴 내용이므로 “학생이 쓴 내용에 따르면”이라는 뜻으로 읽고, 교사가 관찰하거나 확인한 사실처럼 단정하지 않습니다. 근거는 학생이 쓴 문장을 그대로 인용합니다. 쓰지 않은 칸을 약점으로 보지 않습니다.]'

const term=(g:number,s:number)=>`${g}학년 ${s}학기`
const line=(label:string,value:string)=>value.trim()?`${label}: ${value.trim().replace(/\n+/g,' ')}`:''
const block=(lines:string[])=>lines.filter(Boolean).join('\n')

/** 쪽마다 한 영역을 담는다: 1쪽 기본·학교생활·돌아보기·계획, 2쪽 창의적 체험활동, 3쪽 교과(성적·이수 과목·탐구), 4쪽 독서. */
export function selfReportToPages(report:SelfReport,grades:GradeRow[]=[]):string[]{
 const r=normalizeSelfReport(report),b=r.basic
 const first=block([
  '학교생활종합 보고서(학생 작성)',
  b.grade?`학년: ${b.grade}학년`:'',
  line('관심 진로·전공',[b.major1,b.major2].filter(Boolean).join(', ')),
  line('관심을 갖게 된 계기',b.motive),
  line('학급·학교에서 맡은 일과 실제로 한 일',r.community.roles),
  line('친구를 돕거나 의견이 갈릴 때 조정한 일',r.community.helping),
  line('스스로 본 강점',r.reflection.strengths.filter(Boolean).join(' / ')),
  line('스스로 더 채우고 싶은 것',r.reflection.gaps.filter(Boolean).join(' / ')),
  line('공부 습관과 어려운 과목',r.reflection.habits),
  line('남은 학기에 하고 싶은 일',r.plan.todo),
  line('선생님께 묻고 싶은 것, 필요한 도움',r.plan.ask),
 ])
 const creative=block(['6. 창의적 체험활동상황',r.activities.length?'':'학생이 적은 활동이 없습니다.',...r.activities.map(a=>block([
  `${a.grade}학년 ${a.area}${a.name?` | 활동: ${a.name}`:''}${a.period?` | 기간: ${a.period}`:''}${a.role?` | 역할: ${a.role}`:''}`,
  line('한 일',a.did),line('배운 점, 달라진 점',a.learned),
 ]))])
 const gradeLines=gradesToLines(grades)
 const byTerm=new Map<string,string[]>()
 for(const c of r.courses){const k=term(c.grade,c.semester);byTerm.set(k,[...(byTerm.get(k)||[]),`${c.area?c.area+' ':''}${c.subject}${c.credits?`(${c.credits}학점${c.focus?', 힘을 쏟은 과목':''})`:c.focus?'(힘을 쏟은 과목)':''}`])}
 const subjects=block([
  '7. 교과학습발달상황',
  gradeLines.length?'성적(담임 입력)':'성적은 입력되지 않았습니다.',...gradeLines,
  r.courses.length?'이수 과목(학생 작성)':'',...[...byTerm].map(([k,v])=>`${k}: ${v.join(', ')}`),
  line('앞으로 들을 계획인 과목',r.coursePlan),line('듣지 못한 과목과 이유',r.courseMissed),
  r.inquiries.length?'과목별 탐구(학생 작성)':'학생이 적은 과목별 탐구가 없습니다.',
  ...r.inquiries.map(q=>block([
   `${term(q.grade,q.semester)} ${q.subject}${q.topic?`: ${q.topic}`:''}`,
   line('시작한 계기와 질문',q.motive),line('한 일',q.did),line('결과와 알게 된 것',q.result),line('예상과 달랐던 점, 고친 점',q.revised),line('남긴 결과물',q.output),line('다음에 이어 가고 싶은 것',q.next),
  ])),
 ])
 const reading=block(['8. 독서활동상황',r.books.length?'':'학생이 적은 책이 없습니다.',...r.books.map(k=>`${k.title}${k.subject?` | 관련 과목: ${k.subject}`:''}${k.note?` | ${k.note.replace(/\n+/g,' ')}`:''}`)])
 return [first,creative,subjects,reading]
}

/** 전략실의 학번(학년 1자리 + 반 2자리 + 번호 2자리)과 보고서의 학년·반·번호가 다른지. 비교할 수 없으면 false. */
export function differsFromStudent(report:SelfReport,studentNumber:string):boolean{
 const b=report.basic
 if(!/^\d{5}$/.test(studentNumber)||!b.grade||!/^\d{1,2}$/.test(b.classNo)||!/^\d{1,2}$/.test(b.number))return false
 return studentNumber!==`${b.grade}${b.classNo.padStart(2,'0')}${b.number.padStart(2,'0')}`
}
