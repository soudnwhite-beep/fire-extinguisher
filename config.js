// 점검 페이지 설정
// backend.gs 를 웹 앱으로 배포한 뒤 나온 /exec URL 을 여기에 넣는다.
// (백엔드를 재배포해서 URL 이 바뀌면 이 값만 고치고 다시 올리면 된다)
window.APP_CONFIG = {
  BACKEND_URL: 'https://script.google.com/macros/s/AKfycbzX9FSss9I5FU0HzWazdTFWVjj7tZ56HB7CmOiF_c37b0vtpC0WFsIBFDG2HHYUSJ7ytQ/exec',
  // 점검 사이트 초기 진입 비밀번호(공개 장소 QR 무단 점검 방지). 바꾸려면 이 값만 고치면 됩니다.
  GATE_PASSWORD: '2277',
};
