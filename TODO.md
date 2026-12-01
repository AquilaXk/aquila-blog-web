# TODO

## P2 — 렌더러·에디터·SEO·성능 개선
- [ ] [P2] 코드 블록 렌더링 고도화: 미사용 rehype-pretty-code/shiki 죽은 CSS 제거, 비정적 언어 지연 하이라이트 FOUC 완화, 라이트 표면 대비 코드 테마 검토
- [ ] [P2] 인쇄 스타일시트(@media print) 추가 및 모바일 각주 툴팁 Popover API 전환
- [ ] [P2] SEO·신디케이션·AI 디스커버리 확장: /rss.xml·/feed.xml·/feed.json 별칭 및 전문 피드, /llms.txt·/posts/[id].md, sitemap /about 포함, JSON-LD 보강
- [ ] [P2] 에디터 스튜디오 사용성 다듬기: 코드블록 상단 전용 헤더 바, 하단 상태바 구분자·좌측 미니맵 어포던스, 단축키 가이드 동기화, 모바일 블록 핸들·클라우드 10건 초과 다운로드 안내 보완
- [ ] [P2] 번들·런타임 최적화: katex.min.css 조건부 로드, RootLayout 프로덕션 console.error 몽키패치 제거, FeedExplorer·AdminPosts URL/state 양방향 useEffect 단순화
- [ ] [P2] 모달·팔레트 네이티브 dialog 점진 전환 검토 및 토큰·문서 정합화(uiTokens.feed.rail.widthPx 184 vs 220px, release-ui-qa-matrix.md 최신화, site.config.js 레거시 정리)

## P3 — 코드 위생·유지보수성
- [ ] [P3] 600줄 상한 임박 프로덕션 파일 23개(580~599줄) 분할 및 800줄 초과 E2E 스펙 3건 헬퍼 분리
- [ ] [P3] 불필요한 UI 상태 비트마스크 패킹(PostDetail, TagList, PrettyCodeBlock) 해제 및 죽은 코드(FloatingActionRail)·중복(.srOnly, 클립보드 헬퍼) 통합
- [ ] [P3] 백엔드 Slug URL 및 이미지 width/height·LQIP 계약 도입 시 프론트 라우팅·플레이스홀더 연동
