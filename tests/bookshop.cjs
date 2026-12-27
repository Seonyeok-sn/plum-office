'use strict';
// Synthetic bookshop example shared by the offline checks and documentation.
function mockBridge(allowed) {
  if (window !== window.top) return;
  const events = new EventTarget();
  const emit = (data) => queueMicrotask(() => events.dispatchEvent(new MessageEvent('message', { data })));
  const calls = [];
  window.previewTest = {
    calls,
    reply(index, text, usage) {
      emit({ id: calls[index].id, type: 'done', text, usage });
    },
  };
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage({ op, id, model }) {
      if (op === 'ping')
        emit({
          type: 'ready',
          providers: true,
          antigravity: true,
          usageSources: true,
          models: [],
          available: false,
        });
      if (op === 'providers')
        emit({ type: op, id, codex: 'ready', claude: 'ready', antigravity: 'missing', geminiModels: [] });
      if (op === 'enableProviders')
        emit({
          type: 'ready',
          id,
          providers: true,
          enabled: true,
          usageSources: true,
          available: true,
          parallel: 3,
          models: allowed,
          efforts: ['low', 'medium', 'high'],
        });
      if (op === 'start') {
        calls.push({ id, model });
        emit({ id, type: 'started' });
      }
    },
  };
}

function brief() {
  db.ceo = { model: 'sol', fast: 'luna', limit: 5, pause: true, review: false, roomList: false };
  render();
  const step = (skill, model, effort, needs, brief, why) => ({
    skill: Planner.skillLabel(skill),
    model,
    effort,
    needs,
    brief,
    why,
  });
  return {
    request: L(
      '동네 책방에서 여는 한밤의 낭독회를 소개하는 웹페이지를 만들어 줘. 행사 안내와 참가 신청 방법이 바로 보여야 해.',
      'Build a page for a midnight reading at our neighborhood bookshop. Make the event details and sign-up instructions easy to find.'
    ),
    plan: {
      title: L('한밤의 낭독회', 'Midnight reading'),
      room: 0,
      category: Planner.categoryLabel('웹'),
      context: false,
      review: false,
      goal: L('한밤의 낭독회 참가 안내 페이지', 'Bookshop event page'),
      reason: L(
        '세 팀이 화면과 안내 문구, 검색 설명을 나눠 준비해요. 제품개발팀이 결과를 한 페이지로 합쳐요.',
        'Design, Marketing and SEO can work in parallel. Product will combine their contributions in a single page.'
      ),
      steps: [
        step(
          '화면 설계',
          'terra',
          'medium',
          [],
          L('행사 정보와 신청 버튼의 순서를 정하세요.', 'Place the event details and sign-up button.'),
          L('모바일에서도 잘 읽혀야 해요.', 'Check the layout on a small screen.')
        ),
        step(
          '첫 화면 카피',
          'sonnet',
          'medium',
          [],
          L('책방 분위기를 담은 제목과 소개를 쓰세요.', 'Write the title and opening lines.'),
          L('처음 온 독자에게 맞춘 안내예요.', 'Welcome first-time visitors.')
        ),
        step(
          '제목·검색 설명',
          'luna',
          'low',
          [],
          L('검색 결과에 보일 설명을 쓰세요.', 'Draft the search description.'),
          L('주어진 행사명과 장소만 사용해요.', 'Use the supplied event and location.')
        ),
        step(
          '웹 구현',
          'sol',
          'high',
          [0, 1, 2],
          L(
            '세 팀의 제안을 반영해 HTML 페이지를 완성하세요.',
            'Combine the layout, copy and description into one HTML page.'
          ),
          L('세 가지 결과의 일관성을 확인해요.', 'Keep event details consistent.')
        ),
      ],
    },
    replies: [
      L('제목에 이어 장소와 신청 안내를 배치해요.', 'Place directions and registration under the title.'),
      L('책방 불이 꺼지면, 첫 문장을 읽어요.', 'First lines after dark.'),
      L('동네 책방 한밤의 낭독회에 초대합니다.', 'Join the neighborhood bookshop for a midnight reading.'),
    ],
  };
}

async function connectFixture(p, inspect = async () => {}) {
  await p.waitForSelector('#connections[open] .client:not(:has(.checking))');
  await p.check('#use-claude');
  await inspect('connections');
  await p.click('#connections [data-action=step1]');
  await inspect('policy');
  await p.click('#connections [data-action=apply]');
  await p.waitForFunction(() => ui.live.length === 4);
  await p.waitForSelector('#notice', { state: 'hidden' });
}
module.exports = { mockBridge, brief, connectFixture };
