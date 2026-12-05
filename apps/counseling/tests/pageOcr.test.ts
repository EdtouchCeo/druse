import test from 'node:test'
import assert from 'node:assert/strict'
import {fixLatinMisreads,stripRules,tidyOcrText,type OcrWord} from '../src/lib/pageOcr'

const W=200,H=120
function canvas(){const d=new Uint8ClampedArray(W*H*4).fill(255);return d}
const ink=(d:Uint8ClampedArray,x:number,y:number)=>{d[(y*W+x)*4]=d[(y*W+x)*4+1]=d[(y*W+x)*4+2]=0}
const isInk=(d:Uint8ClampedArray,x:number,y:number)=>d[(y*W+x)*4]===0

test('stripRules clears long table rules and keeps short strokes',()=>{
 const d=canvas()
 for(let x=10;x<190;x++){ink(d,x,20);ink(d,x,21)}   // 가로 선
 for(let y=20;y<110;y++)ink(d,10,y)                  // 세로 선
 for(let x=50;x<70;x++)ink(d,x,60)                   // 글자의 가로 획
 for(let y=50;y<75;y++)ink(d,60,y)                   // 글자의 세로 획
 const cleared=stripRules(d,W,H,60)
 assert.ok(cleared>=180*2+90-2)
 assert.ok(!isInk(d,100,20)&&!isInk(d,100,21)&&!isInk(d,10,80))
 assert.ok(isInk(d,55,60)&&isInk(d,60,70))
})

test('stripRules leaves a page without rules untouched',()=>{
 const d=canvas();for(let x=50;x<90;x++)ink(d,x,60)
 assert.equal(stripRules(d,W,H,60),0);assert.ok(isInk(d,70,60))
})

test('tidyOcrText drops stray-mark lines and squeezes gaps without rewriting words',()=>{
 const out=tidyOcrText('7. 교과학습발달상황\n| ㅣ . _\n\n\n\n공통수학1     4     92/86.2     A\n~ -\n3\n회귀식으로   분석함.')
 assert.equal(out,'7. 교과학습발달상황\n\n공통수학1 4 92/86.2 A\n3\n회귀식으로 분석함.')
})

const w=(text:string,confidence:number,x0:number,x1:number):OcrWord=>({text,confidence,bbox:{x0,y0:0,x1,y1:30}})
test('fixLatinMisreads swaps unsure Latin words for the Korean reading and keeps real English',()=>{
 const line={text:'정리해 BE 발표를 CPUS} 와 A(55.2) with of 22만',words:[w('정리해',93,0,90),w('BE',52,100,160),w('발표를',92,170,260),w('CPUS}',31,270,360),w('와',90,370,400),w('A(55.2)',89,410,520),w('with',95,530,600),w('of',77,610,640),w('22만',90,650,720)]}
 const korean=[w('정',93,0,30),w('리',93,30,60),w('해',93,60,90),w('모',93,100,130),w('둠',40,130,160),w('00',26,270,330),w('와',87,335,360),w('스',55,410,440),w('(55.2)',92,440,520),w('위',90,530,560),w('버',90,560,600),w('약',93,610,640)]
 assert.equal(fixLatinMisreads([line],korean),'정리해 모둠 발표를 CPUS} 와 A(55.2) with 약 22만')
})
