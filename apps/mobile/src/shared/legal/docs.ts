/**
 * In-app legal stubs (Korean-first). Full counsel drafts live in docs/legal/*.
 * Not legal advice — reviewable copy for MVP Settings screens.
 */

export type LegalDocSlug = 'privacy' | 'terms' | 'disclaimer';

export type LegalDoc = {
  slug: LegalDocSlug;
  title: string;
  body: string;
};

export const LEGAL_DOCS: Record<LegalDocSlug, LegalDoc> = {
  privacy: {
    slug: 'privacy',
    title: '개인정보처리방침',
    body: `버전 0.1-draft · 법률 자문 전 초안입니다.

1. 총칙
Vita Guard는 건강기능식품(영양제) 습관 관리와 공개된 건강정보를 돕는 앱입니다. 의료기기·진단·치료 앱이 아니며 의학적 조언을 제공하지 않습니다.

2. 수집 항목
• 계정: 이메일, 인증·세션
• 프로필: 표시 이름(선택), 로케일, 타임존
• 습관: 내 스택, 복용 일정, 체크인(intake)
• 기기: 푸시 토큰(선택)
• 매칭: 검색어·바코드·(선택) 라벨 사진/OCR
• 기술 로그: 오류 진단(옵션, PII 최소화)
스택·복용 기록은 건강 인접 행태 정보로 취급합니다. 만 14세 미만은 이용할 수 없습니다.

3. 이용 목적
회원 인증, 스택·습관 지원, 제품 검색·상세(로그인 후), 공표 이슈 Confirmed/Possible 안내 및 Confirmed 푸시, 안정성·문의 대응. 의료 진단·치료 권고·마케팅 판매(MVP)는 하지 않습니다.

4. 보유 기간
계정 유지 중 스택·intake 보관. 계정 삭제 시 프로필·스택·intake·디바이스·pending·관련 저장소·푸시 아웃박스·인증 계정을 즉시 파기합니다(Edge account-delete).

5. 처리 위탁·제3자
Supabase(Auth/DB/Storage/Edge, 프로젝트 fxmxhcyfkokagplitdgi), Expo(배포·푸시), Sentry(옵션 진단), LLM(플래그 on 시 매칭 보조만). 세부 업체는 런칭 전 고지합니다.

6. 국외 이전
Supabase 리전은 대시보드에서 확인합니다. 대한민국이 아닌 경우 국외 이전 고지 및 적법 근거를 스토어 제출 전 반영합니다.

7. 이용자 권리·삭제
설정 → 계정 삭제로 데이터 파기를 요청할 수 있습니다. 문의 채널은 런칭 전 공개합니다.

8. 안전 조치
TLS, RLS 소유자 격리, 클라이언트에 service role 금지, 선택 사진 private·매칭 후 삭제 기본.

전문·체크리스트: 저장소 docs/legal/privacy.md 및 kr-compliance-checklist.md (counsel 리뷰 필수).`,
  },
  terms: {
    slug: 'terms',
    title: '이용약관',
    body: `버전 0.1-draft · 법률 자문 전 초안입니다.

1. 서비스 성격
Vita Guard는 건강기능식품 정보 조회, 복용 습관 관리, 공개 규제 이슈 모니터링 안내를 제공합니다. 의료기기·진단·치료·처방 도구가 아닙니다.

2. 정보 표시
제품·이슈 정보는 출처에 보고된 내용을 정리한 참고 정보입니다. Trust는 Confirmed(확인 링크)와 Possible(미확인 가능 매칭)로 구분되며, 원격 푸시는 Confirmed에 한합니다. “모든 회수를 즉시 알린다”는 약속을 하지 않습니다.

3. 계정
이메일 OTP 가입. 만 14세 미만 이용 불가. 계정 삭제는 설정 메뉴에서 가능하며 관련 데이터는 파기됩니다.

4. 이용자 의무
타인 권리 침해, 대량 무단 수집·재배포, 시스템 남용 금지. 건강 문제는 전문가와 상담하십시오.

5. 알림
복용 리마인더는 기기 로컬 알림에 의존하며 OS·권한에 따라 지연·미발송될 수 있습니다.

6. 면책
고의 또는 중대한 과실이 없는 한, 정보 누락·오탐·지연·제3자 장애에 대해 법령이 허용하는 범위에서 책임을 제한할 수 있습니다.

7. 준거법
대한민국 법. 관할 등 세부는 counsel 확정.

전문: docs/legal/terms.md`,
  },
  disclaimer: {
    slug: 'disclaimer',
    title: '면책 고지',
    body: `Vita Guard는 건강정보 및 복용 습관을 돕는 앱입니다. 의료기기·진단·치료 앱이 아니며, 의학적 조언을 제공하지 않습니다.

• 제품 기능성·섭취 관련 문구는 제조사·공공 출처 등에서 보고된 정보입니다. 개인 맞춤 처방·복약 지도가 아닙니다.
• 식약처 등 회수·판매중지·부적합 안내는 공개 공표 모니터링·연결 결과입니다.
  – Confirmed: 확인된 제품 링크에 대한 사실 고지
  – Possible: 미확인 가능 매칭 (자동 푸시 없음)
• 영양제 섭취와 질환·병용 약물이 있으면 의사·약사와 상담하십시오.
• 로컬 알람은 기기·OS 설정에 따라 울리지 않을 수 있습니다.
• 계정 삭제 시 스택·복용 기록 등 개인 습관 데이터는 파기되며, 의료 기록 보관 목적이 아닙니다.

짧은 카피: 건강정보·습관 앱 · 의료 진단/치료 아님

전문: docs/legal/medical-disclaimer.md`,
  },
};

export function getLegalDoc(slug: string): LegalDoc | null {
  if (slug === 'privacy' || slug === 'terms' || slug === 'disclaimer') {
    return LEGAL_DOCS[slug];
  }
  return null;
}
