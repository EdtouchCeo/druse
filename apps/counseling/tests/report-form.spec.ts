import {test,expect} from '@playwright/test'
import {readFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

// 합성 자료만 쓴다.
const OUT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../test-results/report-form')

test('a student fills the form without login, nothing leaves the browser, and the saved file opens again',async({page})=>{
 await mkdir(OUT,{recursive:true})
 const outside:string[]=[]
 page.on('request',r=>{const u=new URL(r.url());if(u.hostname!=='127.0.0.1'||r.method()!=='GET')outside.push(`${r.method()} ${r.url()}`)})
 await page.goto('/counseling/report-form/')
 await expect(page.getByRole('heading',{name:'학교생활종합 보고서',level:1})).toBeVisible()
 await expect(page.getByText(/여덟 영역 가운데 0개를 적었습니다/)).toBeVisible()

 await page.locator('#sf-basic select').selectOption('2')
 await page.getByLabel('반',{exact:true}).fill('1');await page.getByLabel('번호',{exact:true}).fill('15');await page.getByLabel('이름',{exact:true}).fill('합성학생')
 await page.getByLabel('관심 진로·전공 1').fill('기계공학')
 for(const subject of ['공통수학1','물리학','대수']){
  await page.getByRole('button',{name:'+ 과목 추가'}).click()
  await page.getByLabel('과목',{exact:true}).last().fill(subject)
 }
 await page.getByRole('button',{name:'+ 탐구 추가'}).click()
 const inquiry=page.locator('#sf-inquiries .sf-item').first()
 await inquiry.getByLabel('과목').fill('물리학')
 await inquiry.getByLabel('탐구 주제').fill('전기차 회생 제동')
 await inquiry.getByLabel('한 일').fill('자료를 찾아 모형으로 실험했다.')
 await expect(inquiry.getByText('17 / 600')).toBeVisible()
 await page.getByRole('button',{name:'+ 활동 추가'}).click()
 await page.locator('#sf-activities .sf-item').first().getByLabel('활동 이름').fill('공학 동아리')
 await page.getByLabel('잘하는 것 1').fill('끝까지 해 본다');await page.getByLabel('더 채우고 싶은 것 1').fill('영어')
 await expect(page.getByText(/여덟 영역 가운데 5개를 적었습니다/)).toBeVisible()
 await page.screenshot({path:path.join(OUT,'form-desktop.png'),fullPage:true})

 const downloadPromise=page.waitForEvent('download')
 await page.getByRole('button',{name:'선생님께 보낼 파일 저장'}).click()
 const download=await downloadPromise
 expect(download.suggestedFilename()).toBe('학교생활종합보고서_2학년1반15번.drsr')
 const saved=path.join(OUT,'saved.drsr');await download.saveAs(saved)
 const file=JSON.parse(await readFile(saved,'utf8'))
 expect(file.format).toBe('daeryun-self-report');expect(file.basic.name).toBe('합성학생');expect(file.courses.map((c:{subject:string})=>c.subject)).toEqual(['공통수학1','물리학','대수'])
 expect(file.inquiries[0].did).toBe('자료를 찾아 모형으로 실험했다.')

 // 새로 고쳐도 임시 저장된 내용이 남는다.
 await page.waitForTimeout(600);await page.reload()
 await expect(page.getByLabel('이름',{exact:true})).toHaveValue('합성학생')
 await expect(page.getByText('이 브라우저에 임시 저장된 내용을 불러왔습니다.')).toBeVisible()

 // 지우면 빈 양식이 되고, 저장한 파일을 불러오면 되돌아온다.
 await page.getByRole('button',{name:'이 기기에서 지우기'}).click()
 await page.getByRole('button',{name:'모두 지우기'}).click()
 await expect(page.getByLabel('이름',{exact:true})).toHaveValue('')
 await page.waitForTimeout(700)
 expect(await page.evaluate(()=>localStorage.getItem('dr_self_report_draft_v1'))).toBeNull()
 await page.getByLabel('저장한 학교생활종합 보고서 파일').setInputFiles(saved)
 await expect(page.getByLabel('이름',{exact:true})).toHaveValue('합성학생')
 await expect(page.locator('#sf-inquiries .sf-item').first().getByLabel('탐구 주제')).toHaveValue('전기차 회생 제동')

 // 다른 파일을 올리면 알기 쉬운 말로 알린다.
 await page.getByLabel('저장한 학교생활종합 보고서 파일').setInputFiles({name:'other.json',mimeType:'application/json',buffer:Buffer.from('{"a":1}')})
 await expect(page.getByRole('alert')).toContainText('학교생활종합 보고서 파일이 아닙니다')

 const popupPromise=page.waitForEvent('popup')
 await page.getByRole('button',{name:'인쇄',exact:true}).click()
 const popup=await popupPromise
 await expect(popup.getByRole('heading',{name:'학교생활종합 보고서',level:1})).toBeVisible()
 await expect(popup.getByText('전기차 회생 제동')).toBeVisible()
 await popup.close()
 expect(outside).toEqual([])
})

test('the form is usable on a phone',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/counseling/report-form/')
 await page.getByRole('button',{name:'+ 과목 추가'}).click()
 await page.getByRole('button',{name:'+ 탐구 추가'}).click()
 const wide=await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>window.innerWidth+1).slice(0,5).map(el=>el.tagName+'.'+el.className+':'+Math.round(el.getBoundingClientRect().right)))
 expect(wide).toEqual([])
 await page.screenshot({path:path.join(OUT,'form-phone.png'),fullPage:true})
})
