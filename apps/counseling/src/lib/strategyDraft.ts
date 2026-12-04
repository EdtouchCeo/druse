/*
 * 학생부 분석과 함께 만드는 '전략 초안'.
 *
 * 처리 경계
 * - AI에는 다른 부분과 같이 개인정보를 지운 학생부 글 전체와 고정된 지시문만 보낸다. 앞 단계의 분석 결과는 보내지 않는다.
 * - 초안은 분석 결과와 함께 이 브라우저에만 보관한다. 교사가 '전략 초안 가져가기'로 전략 수립 화면에 옮기고 저장할 때에만
 *   다른 전략과 같이 학교 서버에 저장된다.
 * - 학생이 낸 다른 자료(기본자료·상담)가 없어도 학생부만으로 아홉 항목을 채운다. 없는 사실은 만들지 않는다.
 */
import type {Strategy} from './types'
import {WRITING_STYLE} from './writingStyle'

export interface StrategyDraft {topic:string;strategy:Strategy}
export const STRATEGY_KEYS=['target_major','target_path','strengths','gaps','subject_plan','inquiry_plan','activity_plan','semester_plan','student_message'] as const satisfies readonly (keyof Strategy)[]
/** 서버가 받는 전략 항목의 길이 한도(12,000자)보다 넉넉히 짧게 둔다. */
export const FIELD_CHARS=6000

const GUIDE:Record<keyof Strategy,string>={
 target_major:'관심 전공이나 계열 한두 줄. 교사가 입력한 관심 전공이 있으면 그것을, 없으면 학생부의 과목·탐구·진로활동에서 읽히는 분야를 "탐색 중인 분야"로 적는다. 기록의 관심을 확정된 진로로 단정하지 않는다.',
 target_path:'학생이 관심을 가져 온 문제와 앞으로의 학습·진학 방향 2~3문단. 기록에서 확인한 기반이 앞으로 배울 과목과 새 질문에 어떻게 이어지는지 쓴다.',
 strengths:'기록에서 확인되는 강점. 학년·과목(활동)과 실제 행동을 밝히고, 그 의미와 이어 갈 방향을 구분해 쓴다.',
 gaps:'보완할 점과 필요한 도움. 기록에서 실제로 확인되는 어려움과 앞으로 배울 선수 개념을 구분한다. 기록이 없다는 것만으로 약점을 만들지 않고, 불확실한 것은 확인할 질문으로 남긴다.',
 subject_plan:'앞으로의 교과 학습 준비를 과목(계열)별 블록으로. 각 블록에 "과목:", "현재 근거:", "핵심 개념:", "학습 방법:", "준비 자료:"를 줄바꿈해 쓴다. 앞으로 들을 과목은 "관련 선택과목(학교 개설·이수 조건 확인)"처럼 조건부로 적는다.',
 inquiry_plan:'앞으로 고를 수 있는 서로 다른 탐구 후보 2~3개. 각 후보에 "주제:", "핵심 질문:", "기록 연결:", "선수 개념:", "탐구 방법:", "준비 자료:", "예상 산출물:", "확장 방향:"을 쓴다. 이미 한 활동을 되풀이하게 하지 않는다.',
 activity_plan:'여섯 블록: "영역: 자율·자치활동", "영역: 동아리활동", "영역: 진로활동", "영역: 봉사활동", "영역: 독서활동", "영역: 행동특성 및 종합의견". 블록마다 "현재 근거:", "준비 방향:", "준비할 자료·결과물:", "필요한 도움:", "연결할 교과·탐구:"를 쓴다. 기록이 없는 영역은 성취나 약점을 만들지 않고 조건부 준비와 확인할 점을 쓴다.',
 semester_plan:'현재 학년의 남은 학기부터 졸업까지 학기별 블록("단계: N학년 M학기"). 블록마다 과목과 선택 조건, 학습 개념·방법, 탐구 질문, 준비 결과, 필요한 도움, 다음 단계로 이어지는 이유를 쓴다. 이미 지난 학년은 넣지 않는다.',
 student_message:'학생에게 직접 말하는 안내. "먼저 준비할 것" 2~4가지를 목록으로, 이어 "주제를 고를 때"와 "선생님께 요청할 도움"을 짧은 문단으로 쓴다. 한 문단은 400자를 넘기지 않는다.',
}
const obj=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties})
export const STRATEGY_SCHEMA=obj({
 topic:{type:'string',description:'이 전략의 제목 한 줄(40자 이내). 예: 환경 자료 분석에서 수질 정화 탐구로'},
 ...Object.fromEntries(STRATEGY_KEYS.map(key=>[key,{type:'string',description:GUIDE[key]}])),
})
export const STRATEGY_SYSTEM=`당신은 고등학교 진학 담당 교사가 학생과 상담하기 전에 검토할 학습·진로 전략 초안을 씁니다.
교사가 준 학교생활기록부 글 전체(개인정보는 미리 지움)만 읽고, 학생이 따로 낸 자료나 상담 없이도 전략의 아홉 항목을 모두 채웁니다. 교사가 고쳐 쓴 뒤 확정합니다.

규칙:
- 과거 사실은 원문에 적힌 것만 쓰고 학년·과목(활동)을 밝힙니다. 원문에 없는 활동·성적·수상·자료 보유·상담 내용을 만들지 않습니다.
- 과거 기록은 출발점입니다. 앞으로 배울 과목·개념·새 탐구 질문으로 이어 가고, 이미 한 활동을 다시 하라고 하지 않습니다.
- 앞으로의 과목·학교 활동·자료는 확정된 사실처럼 쓰지 않고 조건부 후보로 제안합니다.
- 합격 가능성, 등급 컷, 대학의 서열을 판단하지 않습니다. 성격·건강·가정환경을 추정하지 않습니다.
- 날짜·요일·시간·마감일을 정하지 않습니다. 시간 계획은 학생이 세웁니다.
- 학교생활기록부에 적을 문장을 대신 써 주지 않습니다.
- 내용이 비었거나 읽히지 않은 항목을 학생의 약점으로 판단하지 않습니다. 그 영역은 확인할 점과 조건부 준비를 씁니다.
- ○○○, [학교], [가림]처럼 가려진 정보를 추측하지 않고, 학생 이름을 쓰지 않습니다.
- 소제목 아래에는 온전한 문장을 씁니다. 항목마다 같은 내용을 되풀이하지 않고, 앞 항목에서 쓴 근거가 뒤 항목의 계획으로 이어지게 씁니다.
- student_message는 학생에게 직접 말하듯 씁니다.
- 각 항목은 지정된 소제목 형식을 따르고, 문단은 줄바꿈으로 나눕니다. 표와 마크다운 기호(#, *, |)는 쓰지 않습니다.

${WRITING_STYLE}`

const str=(v:unknown)=>typeof v==='string'?v.replace(/\r\n?/g,'\n').trim():''
const cut=(s:string,n:number)=>s.length<=n?s:s.slice(0,n).trimEnd()
/** 문자열만 남기고 길이를 맞춘다. 아홉 항목이 모두 비면 초안이 없는 것으로 본다. */
export function normalizeStrategyDraft(raw:unknown):StrategyDraft|null{
 const r=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>
 const strategy=Object.fromEntries(STRATEGY_KEYS.map(key=>[key,cut(str(r[key]),FIELD_CHARS)])) as unknown as Strategy
 if(!STRATEGY_KEYS.some(key=>strategy[key]))return null
 return {topic:cut(str(r.topic).replace(/\n+/g,' '),80),strategy}
}
export function isStrategyDraft(value:unknown):value is StrategyDraft{
 const v=value as Partial<StrategyDraft>|null
 return !!v&&typeof v==='object'&&typeof v.topic==='string'&&!!v.strategy&&STRATEGY_KEYS.every(key=>typeof v.strategy![key]==='string'&&v.strategy![key].length<=FIELD_CHARS)
}
/** 초안을 전략에 옮긴다. overwrite가 아니면 빈 항목만 채운다. 채운 항목 수를 함께 돌려준다. */
export function fillStrategy(current:Strategy,draft:Strategy,overwrite=false):{strategy:Strategy;filled:number}{
 const next={...current};let filled=0
 for(const key of STRATEGY_KEYS)if(draft[key]&&(overwrite||!next[key].trim())&&next[key]!==draft[key]){next[key]=draft[key];filled++}
 return {strategy:next,filled}
}
