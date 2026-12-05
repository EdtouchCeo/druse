<script setup lang="ts">
/* 담임이 성적을 넣는 표. 직접 고치거나, 나이스·엑셀에서 복사한 표를 붙여 넣는다. 값은 부모 화면의 메모리에만 있다. */
import {computed,ref} from 'vue'
import {ClipboardPaste,Plus,X} from 'lucide-vue-next'
import {ACHIEVEMENTS,MAX_GRADE_ROWS,emptyGradeRow,filledGradeRows,gradeLevelOf,hasNineLevelRank,mergeGradeRows,parsePastedGrades,type GradeRow} from '../lib/gradeTable'

const props=defineProps<{modelValue:GradeRow[];grade:number}>()
const emit=defineEmits<{'update:modelValue':[rows:GradeRow[]]}>()
const pasteText=ref(''),pasteGrade=ref(props.grade||1),pasteNote=ref(''),pasteOpen=ref(false)
const terms=[[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]].map(([g,s])=>({value:`${g}-${s}`,label:`${g}-${s}`}))
const level=computed(()=>gradeLevelOf(props.modelValue))
const filled=computed(()=>filledGradeRows(props.modelValue).length)
const nine=computed(()=>hasNineLevelRank(props.modelValue))

function update(i:number,patch:Partial<GradeRow>){emit('update:modelValue',props.modelValue.map((r,j)=>j===i?{...r,...patch}:r))}
function setTerm(i:number,value:string){const [g,s]=value.split('-').map(Number);update(i,{grade:g||1,semester:s||1})}
const digits=(v:string,n:number)=>v.replace(/[^\d.]/g,'').slice(0,n)
function add(){const last=props.modelValue.at(-1);if(props.modelValue.length<MAX_GRADE_ROWS)emit('update:modelValue',[...props.modelValue,emptyGradeRow(last?.grade||props.grade||1,last?.semester||1)])}
function remove(i:number){emit('update:modelValue',props.modelValue.filter((_,j)=>j!==i))}
function applyPaste(){
 const {rows,skipped}=parsePastedGrades(pasteText.value,pasteGrade.value)
 if(!rows.length){pasteNote.value='표에서 성적 줄을 찾지 못했습니다. 과목, 원점수/과목평균, 성취도가 들어 있는 칸을 함께 복사해 붙여 주세요.';return}
 emit('update:modelValue',mergeGradeRows(props.modelValue,rows))
 pasteNote.value=`${pasteGrade.value}학년 성적 ${rows.length}줄을 채웠습니다.${skipped?` 읽지 못한 줄 ${skipped}개는 넘어갔습니다.`:''} 아래 표에서 값을 확인해 주세요.`
 pasteText.value=''
}
</script>

<template>
<div class="ge">
 <div class="ge-head">
  <div><h3>성적 입력 <small>담임 입력 · 넣지 않아도 분석할 수 있습니다</small></h3>
   <p v-if="level" class="ge-level">석차등급 평균 <b>{{level.average.toFixed(2)}}</b> · 석차등급이 적힌 {{level.count}}과목(학점 가중)</p>
   <p v-else class="ge-level">성적이 적힌 과목 {{filled}}개 · 석차등급을 다섯 과목 이상 넣으면 평균을 계산해 진학 정보에 씁니다.</p>
  </div>
  <button type="button" class="secondary compact" :aria-expanded="pasteOpen" @click="pasteOpen=!pasteOpen"><ClipboardPaste :size="16"/>표 붙여넣기</button>
 </div>
 <div v-if="pasteOpen" class="ge-paste">
  <p>나이스 성적 화면이나 엑셀에서 성적 표를 마우스로 끌어 복사(Ctrl+C)한 뒤 아래 칸에 붙입니다(Ctrl+V). 한 학년씩 붙입니다.</p>
  <div class="ge-paste-row">
   <label>붙여 넣을 학년<select v-model.number="pasteGrade"><option :value="1">1학년</option><option :value="2">2학년</option><option :value="3">3학년</option></select></label>
   <label class="ge-grow">복사한 표<textarea v-model="pasteText" rows="4" spellcheck="false" placeholder="학기	교과	과목	학점	원점수/과목평균	성취도	…	석차등급	수강자수"></textarea></label>
  </div>
  <button type="button" class="primary compact" :disabled="!pasteText.trim()" @click="applyPaste">표 채우기</button>
 </div>
 <p v-if="pasteNote" class="ge-note" role="status">{{pasteNote}}</p>
 <p v-if="nine" class="ge-note warn" role="alert">석차등급에 6 이상인 값이 있습니다. 2028학년도 대입 대상 학생은 5등급제입니다. 값을 다시 확인해 주세요.</p>
 <div class="ge-scroll">
  <table class="ge-table">
   <thead><tr><th scope="col">학년-학기</th><th scope="col">교과</th><th scope="col">과목</th><th scope="col">학점</th><th scope="col">원점수</th><th scope="col">과목평균</th><th scope="col">성취도</th><th scope="col">석차등급</th><th scope="col">수강자수</th><th scope="col"><span class="sr-only">지우기</span></th></tr></thead>
   <tbody>
    <tr v-for="(r,i) in modelValue" :key="i">
     <td><select :value="`${r.grade}-${r.semester}`" :aria-label="`${i+1}번째 줄 학년-학기`" @change="setTerm(i,($event.target as HTMLSelectElement).value)"><option v-for="t in terms" :key="t.value" :value="t.value">{{t.label}}</option></select></td>
     <td><input :value="r.area" :aria-label="`${i+1}번째 줄 교과`" maxlength="20" @input="update(i,{area:($event.target as HTMLInputElement).value})"></td>
     <td><input :value="r.subject" :aria-label="`${i+1}번째 줄 과목`" maxlength="30" @input="update(i,{subject:($event.target as HTMLInputElement).value})"></td>
     <td class="num"><input :value="r.credits" :aria-label="`${i+1}번째 줄 학점`" inputmode="numeric" @input="update(i,{credits:digits(($event.target as HTMLInputElement).value,2)})"></td>
     <td class="num"><input :value="r.score" :aria-label="`${i+1}번째 줄 원점수`" inputmode="decimal" @input="update(i,{score:digits(($event.target as HTMLInputElement).value,5)})"></td>
     <td class="num"><input :value="r.average" :aria-label="`${i+1}번째 줄 과목평균`" inputmode="decimal" @input="update(i,{average:digits(($event.target as HTMLInputElement).value,5)})"></td>
     <td class="num"><select :value="r.achievement" :aria-label="`${i+1}번째 줄 성취도`" @change="update(i,{achievement:($event.target as HTMLSelectElement).value})"><option value="">–</option><option v-for="a in ACHIEVEMENTS" :key="a" :value="a">{{a}}</option></select></td>
     <td class="num"><select :value="r.rank" :aria-label="`${i+1}번째 줄 석차등급`" @change="update(i,{rank:($event.target as HTMLSelectElement).value})"><option value="">–</option><option v-for="n in 5" :key="n" :value="String(n)">{{n}}</option><option v-if="Number(r.rank)>5" :value="r.rank">{{r.rank}}</option></select></td>
     <td class="num"><input :value="r.students" :aria-label="`${i+1}번째 줄 수강자수`" inputmode="numeric" @input="update(i,{students:digits(($event.target as HTMLInputElement).value,4)})"></td>
     <td><button type="button" class="icon-button" :aria-label="`${i+1}번째 줄 지우기`" @click="remove(i)"><X :size="15"/></button></td>
    </tr>
    <tr v-if="!modelValue.length"><td colspan="10" class="ge-empty">아직 줄이 없습니다. ‘표 붙여넣기’로 채우거나 ‘과목 추가’로 한 줄씩 넣습니다.</td></tr>
   </tbody>
  </table>
 </div>
 <button type="button" class="secondary compact" :disabled="modelValue.length>=MAX_GRADE_ROWS" @click="add"><Plus :size="15"/>과목 추가</button>
</div>
</template>
