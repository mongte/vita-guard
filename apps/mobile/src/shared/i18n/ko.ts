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
    stubNotice:
      '본 화면은 앱 내 초안입니다. 전문·체크리스트는 저장소 docs/legal 을 참고하며, 스토어 제출 전 법률 검토가 필요합니다.',
  },
  tabs: {
    home: '홈',
    stack: '내 스택',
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
    title: '검색',
    placeholder: '제품 검색은 로그인 후 이용할 수 있습니다.',
    loginRequired: '검색은 로그인 후 이용할 수 있습니다. (익명 검색 비활성)',
  },
  settings: {
    title: '설정',
    account: '계정',
    email: '이메일',
    signOut: '로그아웃',
    notSignedIn: '로그인되지 않음',
    legalSection: '법적 고지',
    privacy: '개인정보처리방침',
    terms: '이용약관',
    disclaimerLink: '면책 고지',
    deleteAccount: '계정 삭제',
    deleteAccountConfirmTitle: '계정을 삭제할까요?',
    deleteAccountConfirmMessage:
      '계정과 내 스택·복용 기록·기기 정보가 영구 삭제됩니다. 이 작업은 되돌릴 수 없습니다.',
    deleteAccountConfirmAction: '삭제',
    deleteAccountNeedLogin: '계정 삭제는 로그인 후 이용할 수 있습니다.',
    deleteAccountFailed: '계정 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    deleteAccountNetworkError: '네트워크 오류로 계정 삭제를 완료하지 못했습니다.',
    deleteAccountSuccess: '계정이 삭제되었습니다.',
    deletingAccount: '계정 삭제 중…',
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
