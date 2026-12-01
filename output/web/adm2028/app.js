// 2028학년도 대입 전형 검색. 틀 없는 정적 화면이고 세 사이트(edtouch.ai, daeryun.life, higo.today)가 같은 파일을 쓴다.
// 데이터는 scripts/adm2028/build_data.py가 만든 data/susi.json, jeongsi.json, meta.json이다.
// 표는 열 방향이고 모든 칸은 글자 사전의 번호(0은 빈 칸)다.
(function () {
  'use strict'

  var CONFIG = window.ADM2028_CONFIG || {}
  var PAGE = 50
  var root = document.getElementById('app')
  document.body.setAttribute('data-theme', CONFIG.theme || 'edtouch')
  if (CONFIG.favicon) {
    var icon = document.createElement('link')
    icon.rel = 'icon'
    icon.href = CONFIG.favicon
    document.head.appendChild(icon)
  }

  var MODES = {
    susi: { label: '수시', file: 'data/susi.json', kindCol: '전형유형', kindLabel: '전형유형' },
    jeongsi: { label: '정시', file: 'data/jeongsi.json', kindCol: '_군', kindLabel: '모집군' },
  }
  // 상세에서 따로 표로 그리거나 감추는 열
  // 행 머리에 이미 보이는 값과, 전형방법 문장이 이미 말하는 단계별 비율 열은 상세에서 되풀이하지 않는다.
  var HIDDEN = { 지역: 1, 대학명: 1, _수능최저: 1, _계열: 1, _군: 1, 전형유형: 1, 모집군: 1, 전형명: 1, 단과대학: 1, 모집단위: 1, 모집인원: 1 }
  var STEP_RATE = /^[12]단계_.+\(%\)$/
  var SUNEUNG = ['수능_국어(%)', '수능_수학(%)', '수능_영어(%)', '수능_탐구(%)', '수능_통합사회(%)', '수능_통합과학(%)']
  var GRADES = ['1등급', '2등급', '3등급', '4등급', '5등급', '6등급', '7등급', '8등급', '9등급']

  var state = {
    mode: 'susi',
    meta: null,
    tables: {},
    filters: emptyFilters(),
    shown: PAGE,
    open: -1,
    matched: [],
    changeQuery: '',
    error: '',
  }

  function emptyFilters() {
    return { uni: '', region: '', kind: '', track: '', unit: '', name: '', min: '', quota: '' }
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  }
  function num(text) {
    var n = Number(String(text).replace(/,/g, ''))
    return isFinite(n) ? n : 0
  }
  function norm(text) {
    return String(text || '').replace(/\s+/g, '').toLowerCase()
  }

  /* ── 접근 확인 ── */
  // gate가 'frame'이면 같은 사이트의 로그인 화면이 띄운 틀 안에서만 연다. 서버가 막는 사이트는 gate를 쓰지 않는다.
  function allowed() {
    if (CONFIG.gate !== 'frame') return true
    try {
      return window.parent !== window && window.parent.location.origin === window.location.origin && window.parent.__adm2028Host === true
    } catch (e) {
      return false
    }
  }
  function syncDark() {
    try {
      var host = window.parent !== window ? window.parent.document.documentElement : null
      var dark = host ? host.classList.contains('dark') : false
      document.body.classList.toggle('dark', dark)
    } catch (e) { /* 다른 주소의 틀이면 밝은 화면으로 둔다 */ }
  }

  /* ── 데이터 ── */
  function load(path) {
    return fetch(path + '?v=' + (CONFIG.dataVersion || '1'), { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('자료를 불러오지 못했습니다(' + res.status + '). 화면을 새로 고친 뒤 다시 열어 주세요.')
      return res.json()
    })
  }
  function prepare(raw) {
    var index = {}
    raw.cols.forEach(function (name, i) { index[name] = i })
    var t = { cols: raw.cols, dict: raw.dict, data: raw.data, rows: raw.rows, index: index }
    t.text = function (row, name) {
      var c = index[name]
      return c === undefined ? '' : raw.dict[raw.data[c][row]]
    }
    t.values = function (name) {
      var c = index[name]
      var seen = {}
      var out = []
      var col = raw.data[c]
      for (var i = 0; i < col.length; i++) {
        if (!seen[col[i]]) { seen[col[i]] = 1; if (raw.dict[col[i]]) out.push(raw.dict[col[i]]) }
      }
      return out.sort(function (a, b) { return a.localeCompare(b, 'ko') })
    }
    return t
  }
  function table() { return state.tables[state.mode] }

  /** 사전에서 글자가 들어 있는 번호만 고른다. 행마다 글자를 비교하지 않으려는 것이다. */
  function idSet(t, colName, query) {
    var q = norm(query)
    var col = t.data[t.index[colName]]
    var seen = {}
    var hit = {}
    for (var i = 0; i < col.length; i++) {
      var id = col[i]
      if (seen[id]) continue
      seen[id] = 1
      if (norm(t.dict[id]).indexOf(q) >= 0) hit[id] = 1
    }
    return hit
  }
  function exactId(t, value) {
    if (!value) return -1
    var id = t.dict.indexOf(value)
    return id < 0 ? -2 : id
  }

  function applyFilters() {
    var t = table()
    var f = state.filters
    var m = MODES[state.mode]
    var tests = []
    function addSet(colName, query) {
      if (!query.trim()) return
      var set = idSet(t, colName, query)
      var col = t.data[t.index[colName]]
      tests.push(function (r) { return set[col[r]] === 1 })
    }
    function addExact(colName, value) {
      if (!value) return
      var id = exactId(t, value)
      var col = t.data[t.index[colName]]
      tests.push(function (r) { return col[r] === id })
    }
    addSet('대학명', f.uni)
    addExact('지역', f.region)
    addExact(m.kindCol, f.kind)
    addExact('_계열', f.track)
    addSet('모집단위', f.unit)
    addSet('전형명', f.name)
    addExact('정원구분', f.quota)
    if (state.mode === 'susi') addExact('_수능최저', f.min)
    var out = []
    for (var r = 0; r < t.rows; r++) {
      var ok = true
      for (var k = 0; k < tests.length; k++) { if (!tests[k](r)) { ok = false; break } }
      if (ok) out.push(r)
    }
    state.matched = out
    state.shown = PAGE
    state.open = -1
  }

  function summaryOf(rows) {
    var t = table()
    var uniCol = t.data[t.index['대학명']]
    var quotaCol = t.data[t.index['모집인원']]
    var unis = {}
    var count = 0
    var total = 0
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i]
      if (!unis[uniCol[r]]) { unis[uniCol[r]] = 1; count++ }
      total += num(t.dict[quotaCol[r]])
    }
    return { unis: count, total: total }
  }

  /** 대학 칸에 적은 말이 한 대학(같은 이름의 캠퍼스 포함)만 가리키면 그 대학의 달라진 점을 찾는다. */
  function changesFor() {
    if (!state.meta || !state.filters.uni.trim() || !state.matched.length) return []
    var t = table()
    var uniCol = t.data[t.index['대학명']]
    var names = {}
    for (var i = 0; i < state.matched.length; i++) names[t.dict[uniCol[state.matched[i]]]] = 1
    if (Object.keys(names).length > 6) return []
    return state.meta.changes.filter(function (c) {
      return c.universities.some(function (u) { return names[u] })
    })
  }

  /* ── 그리기 ── */
  function option(value, label, current) {
    return '<option value="' + esc(value) + '"' + (value === current ? ' selected' : '') + '>' + esc(label) + '</option>'
  }
  function select(id, label, values, current, all) {
    return '<div class="field"><label for="f-' + id + '">' + esc(label) + '</label><select id="f-' + id + '" data-filter="' + id + '">' +
      option('', all || '전체', current) + values.map(function (v) { return option(v, v, current) }).join('') + '</select></div>'
  }
  function input(id, label, value, placeholder, list) {
    return '<div class="field"><label for="f-' + id + '">' + esc(label) + '</label><input id="f-' + id + '" data-filter="' + id +
      '" type="search" autocomplete="off" value="' + esc(value) + '" placeholder="' + esc(placeholder) + '"' + (list ? ' list="' + list + '"' : '') + ' /></div>'
  }

  function renderShell(inner) {
    var home = CONFIG.home ? '<a class="home-link" href="' + esc(CONFIG.home.url) + '">' + esc(CONFIG.home.label) + '</a>' : ''
    var c = state.meta ? state.meta.counts : null
    var lead = c
      ? '전국 ' + c.universities + '개 대학의 2028학년도 전형을 모집단위마다 찾아봅니다. 수시 ' + c.susi.toLocaleString() + '건, 정시 ' + c.jeongsi.toLocaleString() + '건입니다.'
      : ''
    root.innerHTML =
      '<div class="topbar"><h1>2028학년도 대입 전형 검색</h1>' + home + '</div>' +
      '<p class="lead">' + esc(lead) + '</p>' +
      '<div class="modes" role="group" aria-label="보기 선택">' +
      modeButton('susi', '수시') + modeButton('jeongsi', '정시') + modeButton('changes', '대학별 달라진 점') + '</div>' + inner + renderNotice()
  }
  function modeButton(id, label) {
    return '<button type="button" data-mode="' + id + '" aria-pressed="' + (state.mode === id) + '">' + esc(label) + '</button>'
  }
  function renderNotice() {
    if (!state.meta) return ''
    var m = state.meta
    return '<div class="notice"><p>원본은 ' + esc(m.source) + '입니다. ' + esc(m.caution) + '</p>' +
      '<details><summary>표 읽는 법</summary><ul>' + m.notes.slice(1).map(function (n) { return '<li>' + esc(n) + '</li>' }).join('') + '</ul></details></div>'
  }

  function renderSearch() {
    var t = table()
    var m = MODES[state.mode]
    var f = state.filters
    var unis = t.values('대학명')
    var filters =
      '<datalist id="uni-list">' + unis.map(function (u) { return '<option value="' + esc(u) + '">' }).join('') + '</datalist>' +
      '<form class="card" id="filter-form" novalidate><div class="filters">' +
      input('uni', '대학', f.uni, '예: 경북대', 'uni-list') +
      input('unit', '모집단위', f.unit, '예: 간호, 컴퓨터') +
      select('kind', m.kindLabel, t.values(m.kindCol), f.kind) +
      select('region', '지역', t.values('지역'), f.region) +
      select('track', '계열', t.values('_계열'), f.track) +
      input('name', '전형 이름', f.name, '예: 지역균형, 일반') +
      (state.mode === 'susi' ? select('min', '수능최저학력기준', ['있음', '없음'], f.min) : '') +
      select('quota', '정원 구분', t.values('정원구분'), f.quota) +
      '</div><div class="filter-actions"><p class="summary" id="summary" role="status"></p>' +
      '<button type="button" class="btn" id="reset">조건 지우기</button></div></form>'
    renderShell(filters + '<div id="change-box"></div><div id="result-box"></div>')
    renderResults()
  }

  function renderResults() {
    var t = table()
    var rows = state.matched
    var s = summaryOf(rows)
    var summary = document.getElementById('summary')
    if (summary) {
      summary.innerHTML = rows.length
        ? esc(rows.length.toLocaleString()) + '건 <span>· 대학 ' + s.unis + '곳 · 모집인원 ' + s.total.toLocaleString() + '명(인원이 적힌 행만 더함)</span>'
        : '조건에 맞는 전형이 없습니다.'
    }
    var changeBox = document.getElementById('change-box')
    var found = changesFor()
    changeBox.innerHTML = found.length
      ? '<section class="card changes"><h2>2027학년도와 달라진 점</h2>' + found.map(function (c) {
        return (found.length > 1 ? '<p><strong>' + esc(c.name) + '</strong></p>' : '') + '<ol>' + c.items.map(function (x) { return '<li>' + esc(x) + '</li>' }).join('') + '</ol>'
      }).join('') + '<p class="source">출처: ' + esc(state.meta.changesSource) + '</p></section>'
      : ''
    var box = document.getElementById('result-box')
    if (!rows.length) {
      box.innerHTML = '<p class="empty">조건을 줄이거나 다른 말로 찾아보세요. 모집단위는 일부만 적어도 됩니다.</p>'
      return
    }
    var isSusi = state.mode === 'susi'
    var html = '<div class="results"><div class="head-row" aria-hidden="true"><span>대학</span><span>전형</span><span>모집단위</span><span>인원</span><span>' +
      (isSusi ? '전형방법 · 수능최저' : '전형방법 · 수능 반영') + '</span></div>'
    var end = Math.min(state.shown, rows.length)
    for (var i = 0; i < end; i++) html += renderRow(t, rows[i], isSusi)
    html += '</div>'
    if (end < rows.length) {
      html += '<div class="more"><button type="button" class="btn primary" id="more">' + Math.min(PAGE, rows.length - end) + '건 더 보기 (' +
        end.toLocaleString() + ' / ' + rows.length.toLocaleString() + ')</button></div>'
    }
    box.innerHTML = html
  }

  function method(t, r) {
    var one = t.text(r, '1단계_전형방법')
    var two = t.text(r, '2단계_전형방법')
    if (!two) return one
    return '1단계 ' + one + (t.text(r, '1단계_선발비율') ? '(' + t.text(r, '1단계_선발비율') + ')' : '') + ' → 2단계 ' + two
  }
  function suneungLine(t, r) {
    var parts = []
    var names = { '수능_국어(%)': '국', '수능_수학(%)': '수', '수능_영어(%)': '영', '수능_탐구(%)': '탐' }
    Object.keys(names).forEach(function (k) { if (t.text(r, k)) parts.push(names[k] + ' ' + t.text(r, k)) })
    if (parts.length) return (t.text(r, '수능_활용지표') ? t.text(r, '수능_활용지표') + ' · ' : '') + parts.join(' / ')
    return t.text(r, '수능_반영방식') || ''
  }
  function renderRow(t, r, isSusi) {
    var open = state.open === r
    var quota = t.text(r, '모집인원')
    var last = isSusi
      ? (t.text(r, '_수능최저') === '있음' ? '<span class="chip">수능최저 있음</span>' : '')
      : (suneungLine(t, r) ? '<span class="sub">' + esc(suneungLine(t, r)) + '</span>' : '')
    var kind = isSusi ? t.text(r, '전형유형') : t.text(r, '모집군')
    return '<article class="row"><button type="button" class="row-main" data-row="' + r + '" aria-expanded="' + open + '">' +
      '<span><span class="uni">' + esc(t.text(r, '대학명')) + '</span><span class="sub">' + esc(t.text(r, '지역')) + '</span></span>' +
      '<span><span class="cell-label">전형</span>' + (kind ? '<span class="chip">' + esc(kind) + '</span>' : '') + esc(t.text(r, '전형명')) + '</span>' +
      '<span><span class="cell-label">모집단위</span>' + esc(t.text(r, '모집단위')) + (t.text(r, '단과대학') ? '<span class="sub">' + esc(t.text(r, '단과대학')) + '</span>' : '') + '</span>' +
      '<span class="quota">' + (quota ? esc(quota) + '명' : '<span class="sub">약간명·이월</span>') + '</span>' +
      '<span><span class="cell-label">전형방법</span>' + esc(method(t, r)) + (isSusi ? ' ' : '') + last + '</span>' +
      '</button>' + (open ? renderDetail(t, r, isSusi) : '') + '</article>'
  }

  function gradeTable(t, r, prefix, caption) {
    var cells = GRADES.map(function (g) { return t.text(r, prefix + '_' + g) })
    if (!cells.some(Boolean)) return ''
    return '<div class="table-wrap"><table class="mini"><caption>' + esc(caption) + (t.text(r, prefix + '_반영방식') ? ' (' + esc(t.text(r, prefix + '_반영방식')) + ')' : '') +
      '</caption><thead><tr>' + GRADES.map(function (g) { return '<th scope="col">' + g + '</th>' }).join('') + '</tr></thead><tbody><tr>' +
      cells.map(function (c) { return '<td>' + esc(c || '-') + '</td>' }).join('') + '</tr></tbody></table></div>'
  }
  function renderDetail(t, r, isSusi) {
    var skip = {}
    Object.keys(HIDDEN).forEach(function (k) { skip[k] = 1 })
    var extra = ''
    if (!isSusi) {
      var parts = SUNEUNG.filter(function (k) { return t.text(r, k) })
      if (parts.length) {
        extra += '<div class="table-wrap"><table class="mini"><caption>수능 영역별 반영 비율(%)</caption><thead><tr>' +
          parts.map(function (k) { return '<th scope="col">' + esc(k.replace('수능_', '').replace('(%)', '')) + '</th>' }).join('') + '</tr></thead><tbody><tr>' +
          parts.map(function (k) { return '<td>' + esc(t.text(r, k)) + '</td>' }).join('') + '</tr></tbody></table></div>'
      }
      extra += gradeTable(t, r, '영어', '영어 등급별 점수') + gradeTable(t, r, '한국사', '한국사 등급별 점수')
      SUNEUNG.forEach(function (k) { skip[k] = 1 })
      GRADES.forEach(function (g) { skip['영어_' + g] = 1; skip['한국사_' + g] = 1 })
      skip['영어_반영방식'] = 1
      skip['한국사_반영방식'] = 1
    }
    var items = ''
    t.cols.forEach(function (name) {
      if (skip[name] || STEP_RATE.test(name)) return
      var v = t.text(r, name)
      if (!v) return
      items += '<dt>' + esc(name.replace(/_/g, ' ')) + '</dt><dd>' + esc(v) + '</dd>'
    })
    return '<div class="detail"><dl>' + items + '</dl>' + extra + '</div>'
  }

  function renderChanges() {
    var q = norm(state.changeQuery)
    var list = state.meta.changes.filter(function (c) { return !q || norm(c.name).indexOf(q) >= 0 || c.universities.some(function (u) { return norm(u).indexOf(q) >= 0 }) })
    var html = '<div class="card"><div class="filters"><div class="field"><label for="change-q">대학</label>' +
      '<input id="change-q" type="search" autocomplete="off" placeholder="예: 서강대" value="' + esc(state.changeQuery) + '" /></div></div>' +
      '<div class="filter-actions"><p class="summary" role="status">' + list.length + '개 대학 <span>· 2027학년도와 견준 주요 변경 사항</span></p></div>' +
      '<p class="source">출처: ' + esc(state.meta.changesSource) + '</p></div><div class="change-list">'
    html += list.map(function (c) {
      return '<details class="change-item"' + (list.length <= 3 ? ' open' : '') + '><summary>' + esc(c.name) + '</summary><div class="body"><ol>' +
        c.items.map(function (x) { return '<li>' + esc(x) + '</li>' }).join('') + '</ol></div></details>'
    }).join('')
    html += list.length ? '</div>' : '</div><p class="empty">그 이름의 대학은 요약 자료에 없습니다. 수도권 대학과 국립대 80곳만 실려 있습니다.</p>'
    renderShell(html)
  }

  function render() {
    if (state.error) {
      root.innerHTML = '<div class="gate card"><h1>자료를 열지 못했습니다</h1><p>' + esc(state.error) + '</p><button type="button" class="btn primary" id="retry">다시 시도</button></div>'
      return
    }
    if (state.mode === 'changes') { renderChanges(); return }
    if (!table()) {
      renderShell('<p class="loading">' + MODES[state.mode].label + ' 자료를 불러오고 있습니다.</p>')
      return
    }
    renderSearch()
  }

  function ensureTable() {
    if (state.mode === 'changes' || table()) { if (state.mode !== 'changes') applyFilters(); render(); return }
    render()
    var mode = state.mode
    load(MODES[mode].file).then(function (raw) {
      state.tables[mode] = prepare(raw)
      if (state.mode === mode) { applyFilters(); render() }
    }).catch(function (e) { state.error = e.message || '자료를 불러오지 못했습니다.'; render() })
  }

  /* ── 조작 ── */
  var typing = null
  root.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-mode], [data-row], #reset, #more, #retry')
    if (!el) return
    if (el.id === 'retry') { state.error = ''; start(); return }
    if (el.hasAttribute('data-mode')) {
      var next = el.getAttribute('data-mode')
      if (next === state.mode) return
      // 수시와 정시는 걸러 보는 갈래가 달라서 전형유형·모집군과 수능최저 조건만 지운다.
      state.filters.kind = ''
      state.filters.min = ''
      state.mode = next
      ensureTable()
      var pressed = root.querySelector('[data-mode="' + next + '"]')
      if (pressed) pressed.focus()
      return
    }
    if (el.id === 'reset') { state.filters = emptyFilters(); applyFilters(); render(); var first = document.getElementById('f-uni'); if (first) first.focus(); return }
    if (el.id === 'more') {
      var from = state.shown
      state.shown += PAGE
      renderResults()
      var rows = root.querySelectorAll('.row-main')
      if (rows[from]) rows[from].focus()
      return
    }
    if (el.hasAttribute('data-row')) {
      var r = Number(el.getAttribute('data-row'))
      state.open = state.open === r ? -1 : r
      renderResults()
      var again = root.querySelector('[data-row="' + r + '"]')
      if (again) again.focus()
    }
  })
  function onFilter(ev) {
    var el = ev.target
    if (el.id === 'change-q') {
      state.changeQuery = el.value
      clearTimeout(typing)
      typing = setTimeout(function () {
        renderChanges()
        var box = document.getElementById('change-q')
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length) }
      }, 200)
      return
    }
    var key = el.getAttribute && el.getAttribute('data-filter')
    if (!key) return
    state.filters[key] = el.value
    clearTimeout(typing)
    typing = setTimeout(function () { applyFilters(); renderResults() }, el.tagName === 'SELECT' ? 0 : 180)
  }
  root.addEventListener('input', onFilter)
  root.addEventListener('change', onFilter)
  root.addEventListener('submit', function (ev) { ev.preventDefault() })

  function start() {
    if (!allowed()) {
      var login = CONFIG.login || { url: '/', label: '로그인하러 가기' }
      root.innerHTML = '<div class="gate card"><h1>로그인한 뒤에 볼 수 있습니다</h1><p>2028학년도 대입 전형 검색은 로그인한 회원에게 열려 있습니다.</p>' +
        '<a class="btn primary" style="display:inline-flex;align-items:center;text-decoration:none" href="' + esc(login.url) + '" target="_top">' + esc(login.label) + '</a></div>'
      return
    }
    syncDark()
    try {
      if (window.parent !== window) new MutationObserver(syncDark).observe(window.parent.document.documentElement, { attributes: true, attributeFilter: ['class'] })
    } catch (e) { /* 다른 주소의 틀 */ }
    root.innerHTML = '<p class="loading">자료를 불러오고 있습니다.</p>'
    load('data/meta.json').then(function (meta) {
      state.meta = meta
      ensureTable()
    }).catch(function (e) { state.error = e.message || '자료를 불러오지 못했습니다.'; render() })
  }
  start()
})()
