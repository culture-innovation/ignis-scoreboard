# IGNIS 연말대회 실시간 점수판 (v1)

2026. 12. 13 (일) 루돌프 × 산타 · 모바일 웹앱

- 로그인: 이름 + 비밀번호. 일반 회원은 보기만, 운영진만 점수 입력(서버 함수에서 확인 · 10분 10회 실패 시 잠금)
- 맨 위: 현재 승점 · 획득 게임 · 진행 경기 수
- 라운드 탭(1R~6R): 경기 카드를 눌러 점수 입력(0~8) · 저장 즉시 모든 접속자 화면에 반영
- 개인 기록 탭: 남복 · 여복 · 혼복 · 출전 · 승 · 무 · 패 · 득실
- 승점: 승 3 · 무 1 · 패 -1

## 구성
- 화면: `index.html` · `style.css` · `app.js` (GitHub Pages)
- 데이터: Supabase `ignis_2026_matches` · `ignis_2026_players`(읽기 공개), Realtime 구독
- 점수 저장: `ignis_2026_set_score` 함수만 가능(운영진 확인). 비밀번호는 DB에 해시로만 저장, 코드에 없음
- 설정: `config.js`(Git 제외). 배포 때 Actions가 Secrets `SUPABASE_URL` · `SUPABASE_KEY`로 생성
