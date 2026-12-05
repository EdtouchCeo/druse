/*
 * 담임이 넣는 성적 표.
 * 학생이 쓰는 학교생활종합 보고서에는 성적이 없으므로, 분석할 때 담임이 직접 넣거나 나이스·엑셀의 표를 복사해 붙인다.
 * 성적은 이 화면의 메모리에만 두었다가 개인정보를 지운 분석용 글에 실린다. 따로 저장하지 않는다.
 */
import type {Course} from './selfReport'
import {gradeLevel,type GradeLevel} from './admissionAdvice'

export interface GradeRow {grade:number;semester:number;area:string;subject:string;credits:string;score:string;average:string;achievement:string;rank:string;students:string}
export const emptyGradeRow=(grade=1,semester=1):GradeRow=>({grade,semester,area:'',subject:'',credits:'',score:'',average:'',achievement:'',rank:'',students:''})
export const ACHIEVEMENTS=['A','B','C','D','E','P'] as const
export const MAX_GRADE_ROWS=90

/** 학생이 적은 이수 과목으로 표의 줄을 미리 만든다. 성취도와 석차등급만 채우면 된다. */
export function rowsFromCourses(courses:Course[]):GradeRow[]{
 return courses.filter(c=>c.subject.trim()).map(c=>({...emptyGradeRow(c.grade,c.semester),area:c.area,subject:c.subject,credits:c.credits}))
}

const SCORE=/^(\d{1,3}(?:\.\d+)?)\s*\/\s*(\d{1,3}(?:\.\d+)?)$/
const clean=(s:string)=>s.replace(/\s+/g,' ').trim()
const isDigit=(s:string,max:number)=>/^\d{1,3}$/.test(s)&&Number(s)>=1&&Number(s)<=max
const isAchievement=(s:string)=>/^[A-EP]$/i.test(s)
export interface PasteResult {rows:GradeRow[];skipped:number}

/**
 * 나이스 성적 화면이나 엑셀에서 복사한 표를 읽는다. 칸은 탭으로, 줄은 줄바꿈으로 나뉜다고 본다.
 * 제목 줄이 있으면 제목으로 칸을 맞추고, 없으면 값의 모양으로 찾는다(원점수/과목평균은 '92/86.2', 성취도는 A~E, 석차등급은 한 자리 숫자).
 * 학년은 표에 없으므로 붙여 넣을 학년을 받아 쓴다. 학기 칸이 빈 줄은 윗줄의 학기를 따른다.
 */
export function parsePastedGrades(text:string,grade:number,semester=1):PasteResult{
 const lines=text.replace(/\r\n?/g,'\n').split('\n').map(l=>l.split(/\t/).map(clean)).filter(cells=>cells.some(Boolean))
 const rows:GradeRow[]=[];let skipped=0,term=semester,cols:Record<string,number>|null=null
 const header=(cells:string[])=>{
  if(!cells.some(c=>c.replace(/\s/g,'')==='과목'))return null
  const find=(re:RegExp)=>cells.findIndex(c=>re.test(c.replace(/\s/g,'')))
  return {semester:find(/^학기$/),area:find(/^교과/),subject:find(/^과목$/),credits:find(/^(학점|단위)/),score:find(/원점수/),average:find(/^과목평균$/),achievement:find(/^성취도$/),rank:find(/석차등급|^등급$/),students:find(/수강자/)}
 }
 for(const cells of lines){
  const h=header(cells)
  if(h){cols=h;continue}
  const row=emptyGradeRow(grade,term)
  const at=(i:number|undefined)=>(i!==undefined&&i>=0?cells[i]||'':'')
  if(cols){
   const sem=at(cols.semester);if(isDigit(sem,2))term=Number(sem)
   row.semester=term;row.area=at(cols.area);row.subject=at(cols.subject);row.credits=at(cols.credits)
   const score=SCORE.exec(at(cols.score))
   if(score){row.score=score[1]!;row.average=score[2]!}else{row.score=at(cols.score);row.average=at(cols.average)}
   row.achievement=at(cols.achievement).toUpperCase();row.rank=at(cols.rank);row.students=at(cols.students)
  }else{
   const scoreAt=cells.findIndex(c=>SCORE.test(c))
   const achAt=cells.findIndex((c,i)=>i>scoreAt&&isAchievement(c))
   if(scoreAt<0&&achAt<0){skipped++;continue}
   const anchor=scoreAt>=0?scoreAt:achAt
   // 원점수(또는 성취도) 앞쪽: … [학기] [교과] 과목 학점
   const before=cells.slice(0,anchor).filter(Boolean)
   if(before.length&&isDigit(before[before.length-1]!,10))row.credits=before.pop()!
   row.subject=before.pop()||''
   if(before.length&&isDigit(before[0]!,2)){term=Number(before.shift())}
   row.semester=term;row.area=before.pop()||''
   if(scoreAt>=0){const m=SCORE.exec(cells[scoreAt]!)!;row.score=m[1]!;row.average=m[2]!}
   if(achAt>=0){
    row.achievement=cells[achAt]!.toUpperCase()
    const after=cells.slice(achAt+1).filter(Boolean),rankAt=after.findIndex(c=>isDigit(c,9))
    if(rankAt>=0){row.rank=after[rankAt]!;const next=after.slice(rankAt+1).find(c=>/^\d{1,4}$/.test(c));if(next)row.students=next}
   }
  }
  row.achievement=isAchievement(row.achievement)?row.achievement:''
  row.rank=isDigit(row.rank,9)?row.rank:''
  row.credits=isDigit(row.credits,10)?row.credits:''
  if(!row.subject||/합계|이수학점/.test(row.subject+row.area)){skipped++;continue}
  rows.push(row)
 }
 return {rows:rows.slice(0,MAX_GRADE_ROWS),skipped}
}

/** 같은 학년·학기·과목이 이미 있으면 그 줄을 채우고, 없으면 새 줄로 붙인다. */
export function mergeGradeRows(current:GradeRow[],incoming:GradeRow[]):GradeRow[]{
 const out=current.map(r=>({...r})),key=(r:GradeRow)=>`${r.grade}|${r.semester}|${r.subject.replace(/\s/g,'')}`
 for(const row of incoming){
  const found=out.find(r=>key(r)===key(row))
  if(found)Object.assign(found,{...row,area:row.area||found.area,credits:row.credits||found.credits})
  else out.push({...row})
 }
 return out.slice(0,MAX_GRADE_ROWS)
}

export const filledGradeRows=(rows:GradeRow[])=>rows.filter(r=>r.subject.trim()&&(r.achievement||r.rank||r.score))
/** 석차등급이 적힌 줄로 학점 가중 평균을 낸다. 다섯 과목 미만이면 판단하지 않는다. */
export const gradeLevelOf=(rows:GradeRow[]):GradeLevel|null=>gradeLevel(rows.filter(r=>r.rank).map(r=>({subject:r.subject,credits:Number(r.credits)||1,rank:Number(r.rank)})))
/** 5등급제에서 벗어난 석차등급(6~9)이 있는지. 9등급제 성적을 잘못 넣었을 때 알려 주려고 본다. */
export const hasNineLevelRank=(rows:GradeRow[])=>rows.some(r=>Number(r.rank)>5)

/** 분석용 글에 싣는 성적 줄. */
export function gradesToLines(rows:GradeRow[]):string[]{
 return filledGradeRows(rows).map(r=>[
  `${r.grade}학년 ${r.semester}학기`,r.area,r.subject,r.credits?`학점 ${r.credits}`:'',
  r.score?`원점수 ${r.score}${r.average?` / 과목평균 ${r.average}`:''}`:'',r.achievement?`성취도 ${r.achievement}`:'',r.rank?`석차등급 ${r.rank}`:'',r.students?`수강자수 ${r.students}`:'',
 ].filter(Boolean).join(' | '))
}
