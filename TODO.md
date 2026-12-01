# TODO

## P0 — 위생·결함 즉시 수정
- [ ] [P0] 추적 테스트 파일명 4건과 CSP·언펄·설계 문서·테스트 본문의 타 상용 서비스명 및 내부 에이전트 문서 참조 정리
- [ ] [P0] 미정의 모노스페이스 변수(--aq-font-mono, --font-mono) 정의 및 슬래시 메뉴·블록 크롬·코드블록 모노 폰트 스택 단일화
- [ ] [P0] imageLightboxOverlay z-index(180)를 zIndexes.lightbox(220) 또는 네이티브 dialog top-layer로 교정하고 Header z-index 정본 동기화
- [ ] [P0] Footer RSS 링크를 Next Link에서 일반 a 태그로 교체하고 /feed 호스트 가드 보강

## P1 — 독자 UI/UX·디자인 고도화
- [ ] [P1] 홈 피드 정보 구조 정비: 헤더·인라인 검색·좌측 단발 태그 레일 중복 해소, 저자·블로그 소개 히어로 및 시리즈 진입점 배치
- [ ] [P1] 홈 피드 카드(PostCard) 시각 위계 개선: 제목→요약→태그 순서 정리, 읽기 시간·시리즈 배지 표시, 요약 줄 수(2~3줄) 밀도 조정
- [ ] [P1] 포스트 상세 데스크톱 레이아웃 개편: 좌측 하단 TOC 역전 해소(3열 우측 스티키 TOC 또는 상단 TOC 우선 배치), 데스크톱 TOC 행 높이 압축
- [ ] [P1] 포스트 상세 대표 커버 이미지(PostHeaderThumbnail) 노출 정책 확정·연결 및 padding-bottom: 52%를 aspect-ratio로 교체
- [ ] [P1] 연재 시리즈 UX 강화: PostDetailSeriesLookupCard SSR 전환(CLS 제거), 상세 상단 시리즈 배지 추가, /series 아카이브 페이지 신설
- [ ] [P1] 한글·영문 웹폰트 전략 확정(미로드 Pretendard 선언 불일치 해소, self-hosted 서브셋 WOFF2 또는 시스템 스택 일원화, 비표준 font-weight 정리)
- [ ] [P1] 홈(/) ISR 영문 사용자 초기 언어 플래시 해결 및 MetaConfig og:locale·og:image 크기 메타·홈 기본 OG 이미지 보완
- [ ] [P1] 동적 OG 카드(/api/og) 에디토리얼 헤어라인 톤 정합화 및 임의 쿼리 남용·캐시 스래싱 방어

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
