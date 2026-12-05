/*
 * 그림으로 된 쪽에서 글자를 읽는다(글자 인식).
 *
 * 처리 경계
 * - 인식은 이 브라우저 안에서만 한다. 쪽 그림은 어디에도 보내지 않는다.
 * - 인식 엔진(tesseract)과 한글·영문 인식 자료는 이 사이트에 함께 둔 파일만 쓴다. 다른 서버에서 받아 오지 않는다.
 * - 인쇄해서 만든 PDF, 스캔한 학생부처럼 인쇄된 글자를 대상으로 한다. 손글씨는 정확히 읽지 못한다.
 * - 학생부 말고 다른 스캔 문서에도 쓸 수 있게 canvas 하나를 받아 글을 돌려주는 모양으로 둔다.
 */
export const OCR_BASE='/counseling/vendor/tesseract/'
/** PDF 1pt를 몇 화소로 그릴지. 3이면 A4가 약 1,790×2,530화소(216dpi)다. */
export const OCR_SCALE=3

export interface PageReader {read(canvas:HTMLCanvasElement):Promise<string>;close():Promise<void>}
export interface OcrBox {x0:number;y0:number;x1:number;y1:number}
export interface OcrWord {text:string;confidence:number;bbox:OcrBox}
export interface OcrLine {text:string;words:OcrWord[]}
type TessData={text?:string;blocks?:{paragraphs:{lines:OcrLine[]}[]}[]|null}
type TessWorker={setParameters:(p:Record<string,string>)=>Promise<unknown>;recognize:(image:unknown,options?:unknown,output?:unknown)=>Promise<{data:TessData}>;terminate:()=>Promise<unknown>}
type Tess={createWorker:(langs:string[],oem:number,options:Record<string,unknown>)=>Promise<TessWorker>}

export class OcrLoadError extends Error {constructor(){super('ocr');this.name='OcrLoadError'}}

/**
 * 표의 가로·세로 선을 지운다. 선이 글자에 붙어 있으면 인식이 크게 틀어진다.
 * 어두운 화소가 minRun개 넘게 한 줄로 이어진 곳만 흰색으로 바꾼다. 글자의 획은 그보다 짧아 남는다.
 */
export function stripRules(data:Uint8ClampedArray,width:number,height:number,minRun=Math.max(60,Math.round(width*0.045))):number{
 const size=width*height,dark=new Uint8Array(size),kill=new Uint8Array(size)
 for(let i=0;i<size;i++)dark[i]=data[i*4]!*3+data[i*4+1]!*6+data[i*4+2]!<1500&&data[i*4+3]!>127?1:0
 for(let y=0;y<height;y++){
  let run=0
  for(let x=0;x<=width;x++){
   if(x<width&&dark[y*width+x])run++
   else{if(run>=minRun)for(let k=x-run;k<x;k++)kill[y*width+k]=1;run=0}
  }
 }
 for(let x=0;x<width;x++){
  let run=0
  for(let y=0;y<=height;y++){
   if(y<height&&dark[y*width+x])run++
   else{if(run>=minRun)for(let k=y-run;k<y;k++)kill[k*width+x]=1;run=0}
  }
 }
 let cleared=0
 for(let i=0;i<size;i++)if(kill[i]){data[i*4]=data[i*4+1]=data[i*4+2]=255;data[i*4+3]=255;cleared++}
 return cleared
}

/** 인식 결과에서 선·얼룩이 글자로 잘못 읽힌 줄을 덜어 낸다. 글의 내용은 고치지 않는다. */
export function tidyOcrText(text:string):string{
 return text.split('\n').map(l=>l.replace(/[ \t]{2,}/g,' ').trim())
  .filter(l=>!l||/[가-힣A-Za-z0-9]{2}/.test(l)||/^[0-9]$/.test(l))
  .join('\n').replace(/\n{3,}/g,'\n\n').trim()
}

const linesOf=(data:TessData):OcrLine[]=>(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines))
const area=(b:OcrBox)=>Math.max(0,b.x1-b.x0)*Math.max(0,b.y1-b.y0)
const overlap=(a:OcrBox,b:OcrBox)=>Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0))
const SURE=85
/**
 * 한글·영문을 함께 읽으면 한글 낱말이 영문으로 잘못 읽히는 일이 있다('모둠'→'BE', '약'→'of').
 * 같은 그림을 한글만으로 한 번 더 읽어, 영문으로 읽힌 낱말 가운데 확신이 낮은 것만 그 자리의 한글로 바꾼다.
 * 한글 전용 인식은 진짜 영문(CPU, DNA)을 숫자로 읽으므로, 그 자리에 숫자가 있으면 영문을 그대로 둔다.
 */
export function fixLatinMisreads(lines:OcrLine[],korean:OcrWord[]):string{
 return lines.map(line=>{
  let text=line.text.replace(/[\r\n]+$/,''),cursor=0
  for(const word of line.words){
   const at=text.indexOf(word.text,cursor)
   if(at<0)continue
   let next=word.text
   if(/[A-Za-z]/.test(word.text)&&!/[가-힣]/.test(word.text)&&word.confidence<SURE){
    const same=korean.filter(k=>overlap(word.bbox,k.bbox)>0.3*Math.min(area(word.bbox),area(k.bbox)))
    if(same.length&&!same.some(k=>/\d/.test(k.text))&&same.some(k=>/[가-힣]/.test(k.text)&&k.confidence>=SURE)){
     const height=word.bbox.y1-word.bbox.y0
     next=same.map((k,i)=>(i&&k.bbox.x0-same[i-1]!.bbox.x1>height*0.45?' ':'')+k.text).join('')
    }
   }
   text=text.slice(0,at)+next+text.slice(at+word.text.length);cursor=at+next.length
  }
  return text
 }).join(String.fromCharCode(10))
}

/** 인식 엔진을 띄운다. 쓰고 나면 close()로 닫아 메모리를 돌려준다. */
export async function openPageReader():Promise<PageReader>{
 let both:TessWorker,korean:TessWorker
 const opened:TessWorker[]=[]
 try{
  const mod=await import(/* @vite-ignore */ OCR_BASE+'tesseract.esm.min.js') as {default?:Tess}&Partial<Tess>
  const lib=(typeof mod.createWorker==='function'?mod:mod.default) as Tess|undefined
  if(!lib?.createWorker)throw new Error('tesseract')
  const open=async(langs:string[])=>{
   // 1 = LSTM 인식기. 인식 자료는 사이트의 파일을 그대로 읽고 브라우저 저장소에 따로 쌓지 않는다.
   const worker=await lib.createWorker(langs,1,{workerPath:OCR_BASE+'worker.min.js',corePath:OCR_BASE,langPath:OCR_BASE+'lang',workerBlobURL:false,gzip:true,cacheMethod:'none'})
   opened.push(worker)
   // 4 = 한 단으로 된 글로 본다. 학생부처럼 표 안에 글이 긴 문서에서 줄 순서가 가장 잘 지켜진다.
   await worker.setParameters({tessedit_pageseg_mode:'4',preserve_interword_spaces:'1'})
   return worker
  }
  ;[both,korean]=await Promise.all([open(['kor','eng']),open(['kor'])])
 }catch{await Promise.all(opened.map(w=>w.terminate().catch(()=>{})));throw new OcrLoadError()}
 return {
  async read(canvas){
   const ctx=canvas.getContext('2d',{willReadFrequently:true})
   if(ctx){const image=ctx.getImageData(0,0,canvas.width,canvas.height);stripRules(image.data,canvas.width,canvas.height);ctx.putImageData(image,0,0)}
   const output={blocks:true,text:true}
   const [a,k]=await Promise.all([both.recognize(canvas,{},output),korean.recognize(canvas,{},output)])
   const lines=linesOf(a.data)
   return tidyOcrText(lines.length?fixLatinMisreads(lines,linesOf(k.data).flatMap(l=>l.words)):a.data.text||'')
  },
  async close(){await Promise.all(opened.map(w=>w.terminate().catch(()=>{})))},
 }
}
