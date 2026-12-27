'use strict';
// Select only app-authored text. A prompt, a pasted answer or a model reply is never translated here.
const LANGUAGE_KEY = 'plum.office.language';
const LANG = (() => {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved === 'ko' || saved === 'en') return saved;
  } catch {
    /* Storage is optional when using a private browser. */
  }
  return /^ko(?:-|$)/i.test(navigator.language) ? 'ko' : 'en';
})();
const LOCALE = LANG === 'ko' ? 'ko-KR' : 'en-US';
function L(ko, en) {
  return LANG === 'ko' ? ko : en;
}
// WebKit's user agent can say "Macintosh" on another OS or on an iPad.
const isMac = /^Mac/i.test(navigator.platform) && !(navigator.maxTouchPoints > 1);
const desktopOS = isMac ? 'macOS' : 'Windows';
const shortcut = (key, separator = '+') => (isMac ? '⌘' : 'Ctrl') + separator + key;
const keyAttribute = (key) => 'aria-keyshortcuts="' + (isMac ? 'Meta+' : 'Control+') + key + '"';

// A WebKit IME can emit an Enter or Escape with isComposing unset.
const composing = new WeakSet();
document.addEventListener('compositionstart', (event) => composing.add(event.target), true);
for (const type of ['compositionend', 'blur']) {
  document.addEventListener(type, (event) => composing.delete(event.target), true);
}
function composingKey(event) {
  return event.isComposing || event.keyCode === 229 || composing.has(event.target);
}
document.documentElement.lang = LANG;
window.chrome?.webview?.postMessage({ op: 'locale', lang: LANG });

const ariaLabels = {
  side: ['업무와 팀 목록', 'Rooms and teams'],
  shade: ['목록 닫기', 'Close sidebar'],
  center: ['요청과 배정', 'Request and plan'],
  ask: ['CEO에게 요청', 'Your request'],
  right: ['결과물과 실행 설정', 'Results and run settings'],
  closeBrief: ['요약 가리기', 'Hide summary'],
  brief: ['업무 요약', 'Request summary'],
  building: ['사무실 현황', 'Office activity'],
};
for (const [id, pair] of Object.entries(ariaLabels)) {
  document.getElementById(id)?.setAttribute('aria-label', L(...pair));
}

function languageButton() {
  const title = L('Switch to English', '한국어로 전환');
  return btn('language', L('EN', '한국어'), 'barbtn languageButton', title, 'lang="' + L('en', 'ko') + '"');
}

document.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest('[data-do="language"]')) return;
    e.stopImmediatePropagation();
    if (inProgress.size || pipe.busy || exportId) {
      return toast(
        L(
          '작업이나 저장이 끝난 다음 언어를 바꿔 주세요.',
          'Finish running or saving before switching languages.'
        )
      );
    }
    flush();
    if (ui.problem)
      return toast(
        L('초안을 저장한 뒤에 언어를 바꿀 수 있어요.', 'Save your draft before changing languages.')
      );
    try {
      localStorage.setItem(LANGUAGE_KEY, L('en', 'ko'));
    } catch {
      return toast(L('이 기기에 언어 설정을 저장하지 못했어요.', 'Could not save your language preference.'));
    }
    location.reload();
  },
  true
);
