// 사이트마다 이 파일만 다르다. theme: edtouch | daeryun | susung.
// 대륜고는 서버 게이트(netlify/edge-functions/auth-gate.js의 /adm2028)가 로그인한 회원에게만 화면과 자료 파일을 준다.
window.ADM2028_CONFIG = {
  theme: 'daeryun',
  gate: 'none',
  favicon: '/favicon.ico',
  dataVersion: '20261201b',
  home: { url: '/#student/univ/2028', label: '대륜고 사용 설명서로 돌아가기' },
}
