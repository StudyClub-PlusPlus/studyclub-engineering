/** GET /api/me 및 계정 변경 응답. */
export type Account = {
  id: number;
  email: string;
  nickname: string | null;
  picture: string | null;
  role: string;
  createdAt?: string;
  timeZone: string | null;
  onboardingCompletedAt: string | null;
  /** 디스코드 연동 여부(ACCOUNT.DISCORD_ID). GET /api/me 에만 있고, 백엔드 DSC-02 배포 전에는 오지 않는다. */
  discordLinked?: boolean | null;
  /** 연결된 디스코드 username (표시 이름 아님). 미연동이면 null. 숫자 ID 는 내려오지 않는다 */
  discordHandle?: string | null;
  /** 스터디클럽 디스코드 서버에서 보이는 이름. 연동할 때 서버가 디스코드에서 받아 저장한다. 미연동이면 null */
  discordNickname?: string | null;
  /** 이름(실명). 개편 전 가입자는 보충 입력 전까지 null */
  realName: string | null;
  /** 직군 프리셋 코드 또는 직접 입력 원문 */
  jobTitle: string | null;
  /** ISO 3166-1 alpha-2 */
  countryCode: string | null;
  /** 표준 영문 도시 이름 */
  city: string | null;
  /** 온보딩 완료 + 이름·직군·국가·도시 모두 있음. 온보딩 미완료 계정도 false 라서 `onboardingCompletedAt` 과 함께 본다 */
  profileCompleted: boolean;
};
