/**
 * Korean UI hardmap (KD14). Code identifiers stay English.
 * No medical claims — health-info + habit guard only.
 */
export const ko = {
  app: {
    name: 'Vita Guard',
    tagline: '영양제 습관 · 건강정보 가드',
  },
  legal: {
    disclaimer:
      'Vita Guard는 건강정보 및 복용 습관을 돕는 앱입니다. 의료기기·진단·치료 앱이 아니며, 의학적 조언을 제공하지 않습니다.',
    disclaimerShort: '건강정보·습관 앱 · 의료 진단/치료 아님',
  },
  tabs: {
    home: '홈',
    stack: '내 스택',
    scan: '스캔',
    search: '검색',
    settings: '설정',
  },
  home: {
    title: '오늘',
    empty: '로그인한 뒤 내 영양제 스택을 관리할 수 있습니다.',
    placeholder: '오늘의 복용 체크인은 곧 제공됩니다.',
  },
  stack: {
    title: '내 스택',
    placeholder: '등록한 영양제가 여기에 표시됩니다.',
  },
  search: {
    title: '제품 검색',
    subtitle: '제품명·제조사로 건강기능식품을 찾아 보세요.',
    placeholder: '제품 검색은 로그인 후 이용할 수 있습니다.',
    loginRequired: '검색은 로그인 후 이용할 수 있습니다. (익명 검색 비활성)',
    inputPlaceholder: '제품명 또는 제조사 입력',
    minChars: '두 글자 이상 입력해 주세요.',
    noResults: '검색 결과가 없습니다.',
    error: '검색에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    rateLimited: '검색 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
    unknownManufacturer: '제조사 정보 없음',
  },
  scan: {
    title: '바코드 스캔',
    subtitle: '제품 포장의 바코드를 화면 안쪽에 맞춰 주세요.',
    aimHint: '바코드를 사각형 안에 맞춰 주세요',
    permissionTitle: '카메라 권한이 필요합니다',
    permissionBody:
      '제품 바코드를 스캔하려면 카메라 접근을 허용해 주세요. 촬영된 영상은 기기에만 사용되며 서버로 업로드되지 않습니다.',
    permissionBlocked:
      '카메라 권한이 꺼져 있습니다. 설정에서 Vita Guard의 카메라를 허용한 뒤 다시 시도해 주세요.',
    grantPermission: '권한 허용',
    openSettings: '설정 열기',
    searchInstead: '대신 검색으로 찾기',
    searchFallback: '검색으로 찾기',
    matching: '제품 확인 중…',
    missTitle: '목록에서 바코드를 찾지 못했습니다',
    missBody: (barcode: string) =>
      `바코드 ${barcode}에 해당하는 제품이 없습니다. 제품명으로 검색해 보세요.`,
    multiTitle: '여러 제품이 일치합니다',
    multiBody: (barcode: string) =>
      `바코드 ${barcode} — 제조사·이름을 비교해 선택해 주세요.`,
    rescan: '다시 스캔',
    error: '바코드 조회에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    webUnsupported:
      '이 환경에서는 카메라 바코드 스캔을 지원하지 않습니다. 제품명 검색을 이용해 주세요.',
  },
  /** Stretch (PR10d): only shown when ff_ocr_enabled. Cuttable. */
  ocr: {
    cta: '라벨 사진으로 찾기',
    matching: '라벨 글자 인식 중…',
    missTitle: '라벨로 제품을 찾지 못했습니다',
    missBody: '인식된 글자로 일치하는 제품이 없습니다. 제품명 검색을 이용해 보세요.',
    multiTitle: '라벨 인식 결과',
    multiBody: '제조사·이름을 비교해 선택해 주세요.',
    stubUnavailable:
      '이 기기에서는 온디바이스 글자 인식(OCR)을 사용할 수 없습니다. 제품명 검색을 이용해 주세요.',
    noTokens: '라벨에서 글자를 읽지 못했습니다. 밝은 곳에서 제품명을 다시 찍어 보세요.',
    permission: '라벨 사진을 찍으려면 카메라 접근을 허용해 주세요. 사진은 기기에만 사용됩니다.',
    error: '라벨 인식에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    engineStub: 'OCR 엔진: stub (네이티브 미지원)',
  },
  product: {
    title: '제품 정보',
    notFound: '제품을 찾을 수 없습니다.',
    error: '제품 정보를 불러오지 못했습니다.',
    doseTiming: '섭취·용량 안내',
    dailyDose: '1일 섭취량',
    howToTake: '섭취 방법',
    timing: '섭취 시점',
    minInterval: '최소 섭취 간격',
    minIntervalValue: (hours: number) => `${hours}시간`,
    form: '제형',
    claims: '기능성 표시',
    noClaims: '등록된 기능성 표시가 없습니다.',
    ingredients: '원료·성분',
    noIngredients: '등록된 성분 정보가 없습니다.',
    source: '출처',
    addToStack: '내 스택에 추가 (확인)',
  },
  confirm: {
    title: '제품 확인',
    subtitle:
      '스택에 추가하기 전에 아래 정보가 맞는지 확인해 주세요. 잘못 등록하면 이슈 안내가 달라질 수 있습니다.',
    name: '제품명',
    manufacturer: '제조사',
    brand: '브랜드',
    barcode: '바코드',
    reportNo: '품목제조신고번호',
    notAvailable: '정보 없음',
    confirm: '이 제품이 맞아요',
    stackAddLater: '스택 저장은 곧 제공됩니다. 지금은 확인 화면만 지원합니다.',
  },
  trust: {
    sectionTitle: '공표 모니터링',
    narrowCopy: '식약처 등 공표 모니터링 + 가능 매칭 안내 (모든 회수 즉시 알림이 아닙니다)',
    confirmed: '확인됨',
    possible: '가능 매칭',
    possibleCopy: '미확인 가능 매칭 — 공식 공표를 확인하세요',
    noneActive: '연결된 활성 공표가 없습니다.',
    viewSource: '출처 보기',
    untitledIssue: '공표 항목',
  },
  settings: {
    title: '설정',
    account: '계정',
    email: '이메일',
    signOut: '로그아웃',
    notSignedIn: '로그인되지 않음',
  },
  auth: {
    loginTitle: '이메일로 시작',
    loginSubtitle: '6자리 인증 코드를 이메일로 보내 드립니다.',
    emailLabel: '이메일',
    emailPlaceholder: 'you@example.com',
    sendCode: '인증 코드 받기',
    sending: '전송 중…',
    verifyTitle: '인증 코드 입력',
    verifySubtitle: (email: string) => `${email} 으로 보낸 6자리 코드를 입력하세요.`,
    otpLabel: '6자리 코드',
    otpPlaceholder: '000000',
    verify: '확인',
    verifying: '확인 중…',
    resend: '코드 다시 받기',
    resendIn: (seconds: number) => `${seconds}초 후 다시 받기`,
    changeEmail: '이메일 변경',
    invalidEmail: '올바른 이메일 주소를 입력해 주세요.',
    invalidOtp: '6자리 숫자를 입력해 주세요.',
    sendFailed: '인증 코드 전송에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    verifyFailed: '인증에 실패했습니다. 코드를 확인해 주세요.',
    notConfigured:
      'Supabase 설정이 없습니다. EXPO_PUBLIC_SUPABASE_ANON_KEY를 .env에 넣어 주세요.',
    magicLinkSecondary: '매직 링크로 받기 (보조)',
  },
  notFound: {
    title: '페이지 없음',
    body: '요청하신 화면을 찾을 수 없습니다.',
    goHome: '홈으로 가기',
  },
  common: {
    loading: '불러오는 중…',
    error: '문제가 발생했습니다.',
    retry: '다시 시도',
    cancel: '취소',
    back: '뒤로',
  },
} as const;

export type KoDict = typeof ko;

/** Simple t() helper — key path with optional interpolator args via function values */
export function t<K extends keyof typeof ko>(section: K): (typeof ko)[K] {
  return ko[section];
}
