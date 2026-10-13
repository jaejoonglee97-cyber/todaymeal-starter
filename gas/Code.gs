/**
 * 오늘한끼 · 구글 앱스 스크립트 웹앱
 *
 * 화면 파일(HTML)을 웹앱으로 보여 줍니다.
 *   웹앱주소            → 위생관리 화면
 *   웹앱주소?page=hygiene → 위생관리 화면
 *
 * 기록은 아직 각자 브라우저에만 저장됩니다.
 * 구글 스프레드시트 저장은 정해지면 이 파일에 추가합니다.
 */

// 주소의 page 값 → [HTML 파일 이름, 브라우저 탭 제목]
var PAGES = {
  hygiene: ['hygiene', '위생관리 · 오늘한끼']
};
var DEFAULT_PAGE = 'hygiene';

function doGet(e) {
  var key = (e && e.parameter && e.parameter.page) || DEFAULT_PAGE;
  var page = PAGES[key] || PAGES[DEFAULT_PAGE];

  var template = HtmlService.createTemplateFromFile(page[0]);
  template.appUrl = ScriptApp.getService().getUrl();

  return template.evaluate()
    .setTitle(page[1])
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// HTML 안에서 <?!= include('common'); ?> 로 공통 CSS를 넣을 때 씁니다.
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
