/* 앱 출시 알림·베타 신청을 받을 구글 설문지 (signup.js 가 읽음). 비어 있으면 신청 칸이 안 보임.
   채우는 법: 설문지 '미리 채워진 링크'의 주소에서
   action = https://docs.google.com/forms/d/e/<설문지ID>/formResponse
   email/beta/from = 각 질문의 entry.숫자 */
window.SIGNUP = {
  action: "",
  email: "",
  beta: "",
  from: ""
};
