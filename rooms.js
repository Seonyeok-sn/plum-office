'use strict';

// Room suggestions stay on this device. Drafts, attachments and unfinished replies
// are never search evidence. A room match and permission to reuse context differ.
(function () {
  const L = globalThis.L || ((ko) => ko);
  const planner = typeof module === 'undefined' ? window.Planner : require('./planner.js');
  const categoryLabel = planner?.categoryLabel || ((s) => s);
  const categoryKey = planner?.categoryKey || ((s) => s);
  const skillKey = planner?.skillKey || ((s) => s);
  const compact = (text) =>
    String(text ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/gu, '');
  const web = /웹(?:사이트|페이지|앱|개발|제작)|홈페이지|랜딩페이지|사이트|쇼핑몰|html|모바일메뉴|website/;
  const changing =
    /고쳐|다듬|바꿔|수정|보완|추가|없애|삭제|줄여|늘려|짧게|길게|바꾸|리뉴얼|개선|고치|넣어|빼줘|키워|줄이|크게|작게|옮겨|다시써/;
  const webRevision =
    /(?:모바일|메뉴|접속|폰에서|휴대폰|페이지|화면|링크|로고|폰트|글자|배경|버튼|상단|하단|헤더|푸터|가로폭|세로폭|반응형|여백|레이아웃|색상|색감|탭에서|스크롤|이미지|위치).{0,45}(?:안보|안돼|안되|안눌|가려|겹쳐|깨져|깨지|수정|예쁘|잘려|짤려|짤리|바꿔|작게|크게|키워|옮겨|보완|고쳐|추가|신경써|줄여|늘려|만들|넣어|빼줘|삭제|지워|다시)/;
  const fresh =
    /(?:새로운|다른|별개(?:의)?|별도(?:의)?|신규|새)(?:새)?(?:채팅|대화|방(?:에|으|을|만)|프로젝트|업무|작업|주제|질문|사이트|웹|홈페이지|앱|프로그램|건으로)|(?:이전|기존|앞)(?:내용|작업|결과|대화|맥락)(?:과|와|은|는|을|를)?(?:무관|별개|빼고|무시|잊고)|새로시작|처음부터새로/;
  const reference =
    /^(?:아까|방금|이전(?:의|에|결과|답|내용|작업)|앞에서|앞서|위에서|그거|그건|그걸|그안|이거|이걸|(?:이|그|위)(?:내용|결과|답|글|원고|문장|메모|코드|버전|초안)|여기서|여기에|거기에|계속해|이어서|이대로|그대로|같은방식|좀더짧게|더짧게|더길게|다시써|다시해|짧게해|한줄로줄)/;
  const shorten =
    /^(?:요점|핵심|중요한내용)?(?:을|만)?(?:[0-9한두세네다섯여섯일곱여덟아홉열]+(?:줄|문장|자)(?:만|로|으로|이내로))?(?:요약|정리|추려|줄여)(?:해|해서)?(?:줘|주세요)?[.!?]*$/;
  const labels = planner?.categories || [
    '잔업',
    '웹',
    '개발',
    '기획',
    '분석',
    '공부',
    '콘텐츠',
    '사무',
    '디자인',
    '기타',
  ];

  // English commands must also be direct. A quoted command, a question about
  // creating a room or a request for an external chat stays ordinary text.
  function englishCreation(q) {
    const m = q.match(
      /^(?:please +)?(?:in +plum +office,? +)?(create|start|make|open) +(?:a +)?(new +)?(test +)?(?:chat ?room|chat|room|conversation)\b(.*)$/is
    );
    if (!m || (m[1].toLowerCase() === 'open' && !m[2])) return null;
    let rest = m[4].trim().replace(/^in plum office\b */i, ''),
      title = m[3] ? 'Test' : '';
    let plainName = false;
    const external =
      /\b(?:on|in|via|with|using|instead|without|slack|discord|telegram|whatsapp|chatgpt|codex|teams)\b/i;
    if (/^for testing\b/i.test(rest)) {
      title = 'Test';
      rest = rest.replace(/^for testing\b */i, '');
    }
    const name = rest.match(
      /^(?:(?:named|called|titled) +)?(?:"([^"\n]{1,60})"|'([^'\n]{1,60})'|“([^”\n]{1,60})”|‘([^’\n]{1,60})’)(.*)$/is
    );
    if (name) {
      title = (name[1] || name[2] || name[3] || name[4]).trim();
      if (!title || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(title)) return null;
      rest = name[5].trim();
    } else if (/^(?:named|called|titled)\b/i.test(rest)) {
      const unquoted = rest.match(
        /^(?:named|called|titled) +([\p{L}\p{N}_+&. -]{1,60}?)(?= *[,:!\n]| *\.(?: |$)| +(?:and|then)\b|$)(.*)$/isu
      );
      if (!unquoted) return null;
      title = unquoted[1].trim();
      if (!title || external.test(title)) return null;
      plainName = true;
      rest = unquoted[2].trim();
    }
    if (/^[.!]?$/.test(rest)) return { title, work: '', starter: false };
    const join = rest.match(/^(?:,? *(?:and +(?:then +)?|then +)|[:\n] *|[.!] +(?:then +)?)(.+)$/is);
    if (!join) return null;
    const task = join[1].trim();
    if (
      !task ||
      /^(?:please +)?(?:do not|don['’]t|not|invite|add (?:members|users)|send|share|join|connect|upload|publish|instead|without|or)\b/i.test(
        task
      )
    )
      return null;
    // "Research and Development" is a room name. A conjunction in an
    // unquoted title must not silently turn into a model call.
    if (
      plainName &&
      /^and +/i.test(rest) &&
      !/^(?:and +)(?:then |please |run|start|do|perform|execute|write|draft|summari[sz]e|translate|calculate|explain|plan|list|make|create|build|compare|analy[sz]e|review|answer|tell|give|say|ask|prepare|generate|design|check|find)\b/i.test(
        rest
      )
    ) {
      const combined = (title + ' ' + rest).replace(/[.!]$/, '');
      if (external.test(combined) || !/^[\p{L}\p{N}_+&. -]{1,60}$/u.test(combined)) return null;
      return { title: combined, work: '', starter: false };
    }
    const starter =
      /^(?:run|start|do|perform|execute) (?:a |one )?(?:simple |quick |sample |basic |test )?(?:task|test|job)[.!]?$/i.test(
        task
      );
    return {
      title,
      starter,
      work: starter ? 'Write one short welcome line for the new room. Return only the line.' : task,
    };
  }

  function englishSignals(text) {
    const s = String(text ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/^(?:please|could you|can you) /, '');
    const change =
      /\b(?:revise|edit|fix|change|adjust|add|update|remove|delete|move|replace|improve|rewrite|shorten|expand|rework|redesign|increase|decrease|bigger|larger|smaller|shorter|longer|hide|show)\b/.test(
        s
      );
    const broken =
      /\b(?:broken|fails?|not (?:working|visible|showing)|isn't (?:working|visible|showing)|overlaps?|cut off|hidden|missing|clipped|doesn't (?:work|show))\b/.test(
        s
      );
    const page =
      /\b(?:mobile|menu|page|screen|link|logo|font|button|background|header|footer|spacing|layout|colou?r|scroll|image|tab|sidebar|navigation)\b/.test(
        s
      );
    const website =
      /\b(?:web ?(?:app|page|site)s?|site|landing page|home ?page|html|online store|one[ -]page)\b/.test(s);
    const build = /\b(?:build|make|create|implement|develop|code|generate)\b/.test(s);
    const fresh =
      /\b(?:new|different|separate|another|unrelated|fresh) (?:chat|room|conversation|topic|project|task|question|website|site|web app|app|program|home ?page|landing page)\b|\b(?:start over|from scratch|ignore (?:the )?(?:previous|last) (?:answer|result|request|task))\b/.test(
        s
      );
    const reference =
      /^(?:continue|go on|try again|same as before|as above|(?:rewrite|shorten|summari[sz]e|edit|revise|change|fix|make|translate|use|expand|improve|proofread) (?:it|that|this|these|the (?:last|previous|above) (?:draft|version|result|answer|reply|text))|(?:the |your )?(?:last|previous|above) (?:answer|response|result|draft|version)|(?:shorter|longer|more concise)[.!?]*$)\b/.test(
        s
      );
    const ownText =
      /^(?:translate|rewrite|summari[sz]e|proofread|rephrase|shorten|make this shorter)\b/.test(s) &&
      /["“「]|(?:^| )'[^']+'|:\s*\S/.test(s);
    return {
      change,
      fresh,
      reference,
      ownText,
      web: website && (build || change),
      webEdit: page && (change || broken),
    };
  }

  // Parse only a direct instruction at the start of the user's composer.
  // Neither model output nor files nor quoted examples can create a room.
  function creation(text) {
    let q = String(text || '')
      .trim()
      .normalize('NFC');
    if (/^(?:please|in|create|start|make|open)\b/i.test(q)) return englishCreation(q);
    if (!/채팅\s*방|대화\s*방|새\s*방/.test(q.slice(0, 112))) return null;
    q = q
      .replace(/^(?:플럼\s*오피스|plum\s*office|이\s*앱)(?:에서|에)\s*/i, '')
      .replace(/^(?:새로운|신규|별도(?:의)?|새)(?=\s|채팅|대화|방)/, '')
      .trimStart();
    q = q.replace(/^방(?=을|\s|만들|생성|개설|열어)/, '채팅방');
    const m = q.match(
      /^([^\n]{0,90}?)(?:채팅\s*방|대화\s*방)(?:을|를)?\s*(?:(?:한\s*개|하나|1개|좀|새로)\s*){0,2}([\s\S]+)$/
    );
    if (!m) return null;
    const prefix = m[1]
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/ (?:새|새로운|신규|별도)$/, '')
      .replace(/(?:이?라는|이?란)\s*(?:이름(?:의|으로))?$/, '')
      .trim();
    const quoted = prefix.match(/^["'“‘「]([^"“”'‘’「」]{1,60})["'”’」]$/);
    const title = quoted ? quoted[1].trim() : prefix;
    const external =
      /카톡|카카오|슬랙|디스코드|텔레그램|오픈\s*채팅|라인에서|단톡|챗지피티|chatgpt|codex|코덱스|whatsapp|discord|slack|외부|초대/i;
    const indirect = /방법|대신|예시|번역|문구|명령|어떻게|왜|설명|하지\s*마|말고|없이|[은는이가를을] /;
    if (
      !quoted &&
      (!/^[\p{L}\p{N}_+&. -]{0,48}$/u.test(title) || external.test(title) || indirect.test(title))
    )
      return null;
    const rest = m[2].trim();
    const only =
      /^(?:만들어|생성\s*해|개설\s*해|열어)(?:\s*(?:줘요?|주세요|주라|주렴|봐|봐줘|봐라|줄래|줄래요|주실래요|라|주십시오|주실 수 있나요))?[.?!~]*$|^(?:생성|개설|만들기)[.!]*$/;
    if (only.test(rest)) return { title, work: '', starter: false };
    const joined = rest.match(
      /^(?:만들고|만들어서|만든\s*(?:후|다음)(?:에)?|(?:생성|개설)\s*(?:하고|해서|한\s*(?:후|다음)(?:에)?|후)|열고|열어서|(?:만들어|생성해)\s*줘[.!])[\s,]*(?:그리고\s*)?(?:(?:거기|그\s*방|해당\s*방)에서\s*)?([\s\S]+)$/
    );
    if (!joined) return null;
    const task = joined[1].trim();
    if (
      !task ||
      /^(?:싶|도\s|말고|나서\s*싶|있는|있어)|무슨\s*뜻|라는\s*(?:말|문장|요청)|방법을?\s*알려|(?:하지|만들지)\s*(?:마|말)/.test(
        task
      )
    )
      return null;
    const starter =
      /^(?:아무|아주|적당히|테스트로|간단한|간단히|쉬운|가벼운|테스트용?|샘플)*(?:작업|업무|테스트)(?:을|를)?(?:하나|1개|한개|한번)?(?:실행|수행|진행|처리|시작)?해(?:줘요?|주세요|라|주라|봐|봐라|줄래요?)?[.!?~]*$/.test(
        compact(task)
      );
    return {
      title,
      starter,
      work: starter ? '새 채팅방에서 쓸 짧은 환영 문구를 한 줄만 써 줘. 문구만 답해 줘.' : task,
    };
  }

  function category(ask, steps) {
    const q = compact(ask);
    const last = steps?.at(-1) || {};
    const skill = skillKey(last.skill);
    if (last.web || skill === '웹 구현') return '웹';
    if (englishSignals(ask).web && (!last.team || last.team === 'product')) return '웹';
    if (web.test(q) && (changing.test(q) || /만들|제작|구현|개발|짜줘|구축/.test(q))) return '웹';
    if (
      /공부|학습|복습|시험대비|탐구보고서/.test(q) ||
      skill === '개념 학습' ||
      (skill === '일정 계획' && /\b(?:study|revision|exam|learning)\b/i.test(ask))
    )
      return '공부';
    if (last.team === 'product' || last.team === 'auto') return '개발';
    if (last.team === 'design') return '디자인';
    if (
      last.join &&
      /사업성|사업계획|창업|마케팅전략|출시계획|캠페인|businessplan|businessmodel|marketingstrategy|launchplan|campaign/.test(
        q
      )
    )
      return '기획';
    if (['아이디어 탐색', '일정 계획', '캠페인 기획', '성장 실험', '의사결정'].includes(skill)) return '기획';
    if (['marketing', 'social', 'seo', 'ads'].includes(last.team)) return '콘텐츠';
    if (['research', 'growth', 'expert'].includes(last.team)) return '분석';
    if (['문서 작성', '메일·공지', '회의록 정리'].includes(skill)) return '사무';
    if (last.quick || last.team === 'office') return '잔업';
    if (/개발|코드|프로그램|구현|자동화|programming|coding|automation/.test(q)) return '개발';
    if (/사업계획|기획|아이디어|캠페인|businessplan|brainstorm|campaign/.test(q)) return '기획';
    if (/분석|비교해|조사해|통계|analy[sz]e|research|compare/.test(q)) return '분석';
    if (/뉴스레터|블로그|문구|콘텐츠|소개글|대본|newsletter|blog|socialmedia/.test(q)) return '콘텐츠';
    return '잔업';
  }

  const noise = new Set(
    (
      '웹 개발 기획 분석 공부 콘텐츠 잔업 사무 디자인 프로젝트 프로그램 앱 어플 웹앱 애플리케이션 웹사이트 사이트 ' +
      '홈페이지 웹페이지 페이지 랜딩페이지 제작 구현 기능 개발자 제품개발 팀 개발팀 마케팅 리서치 전문가 자동화 ' +
      '웹디자인 html css javascript ui ux seo sns ai gpt ceo 모바일 메뉴 화면 첫화면 메인 버튼 헤더 푸터 로고 폰트 색상 ' +
      '글자 크기 추가 변경 개선 업데이트 수정 검토 보완 작업 업무 관련 계획 일정 아이디어 과제 상세 파일 단일 ' +
      '버전 정렬 배치 간격 크기 색깔 위치 이름 글꼴 색감 이미지 배경 테마 레이아웃 전에 그럼 대해 대한 ' +
      '채팅방 채팅 대화 질문 내용 결과 보고서 문서 글 글쓰기 요청 답변 자료 안내 안내문 글로 영상 광고 검색 ' +
      '정리 번역 요약 초안 대본 뉴스레터 게시물 카피 소개 소개글 문구 문장 제목 메일 이메일 회의록 데이터 ' +
      '평가 조사 확인 비교 전략 추천 다시 이번 이번엔 다음 아까 기존 새로 새로운 다른 처음 이전 마지막 이번에 ' +
      '기록 보고 관련된 개봉한 간단한 신규 최근 최고의 최신 수정된 저렴한 가장 알려주세요 알려줄래 ' +
      '하나 내가 지금 바로 여기 정리해줘 이거 이걸 그거 그걸 저거 우리 기준 위주 계속 이어서 오늘 내일 ' +
      '간단히 자세히 짧게 길게 쉽게 예시 설명 방법 차이 알려줘 무엇 얼마 정도 어떤 얼마나 언제 ' +
      '웹을 웹이 웹에 웹의 앱을 웹좀 작업한 지난번 앞에 저번에 지금까지 부탁할게 스타일 글씨 ' +
      'a an the to of in on from at as is are was were me my your his her our their and then for with into this that its it these those its new old other ' +
      'make please build create add remove revise rewrite change move put update fix edit shorten adjust do not only can could should would will did you ' +
      'what why where when which who how many much long about use using need want write draft by has have had but or same also after first next last about section before after later ' +
      'quick web planning development analysis study content design office other website websites webpage webpages site sites page pages homepage landing project app application ' +
      'button mobile menu link screen header footer color colors colour colours palette font layout width height logo text image background spacing navigation title ' +
      'chat room request help answer prompt question task response data file document report article post email letter newsletter caption feedback notes meeting ' +
      'showing show broken missing visible hidden overlaps cut off clipped larger smaller brighter bigger darker black white blue green red dark light bold ' +
      'working style format translate summarize summarise analyze analyse research compare schedule plan clean single simple short longer shorter more less ' +
      'newest latest recently previous result version return give explain generate develop implement include draft copy introduction team marketing first final ' +
      'test friendly teach action items extract deadlines owners check verify facts review ideas brainstorm evaluate attached attachment based contact reservation ' +
      'booking signup register sign login phone phones desktop device devices responsive broken cut clipped move position overlap icon icons hidden not visible'
    ).split(' ')
  );
  // Generic nouns can describe a new room, but cannot identify a project by themselves.
  const generic = new Set(
    '포스터 작가 신진 작품 관람 카페 전시 전시회 전시장 매장 쇼핑몰 서점 박물관 예약 주문 음식점 식당 회사 가게 브랜드 학교 여행 독서 모임 서비스 제품 개인 포트폴리오 소설 게임 블로그 시장 경쟁사 신제품 판매 성과 이용자 소비자 고객 후기 피드백 cafe café coffee shop store club books book bookstore bookshop restaurant portfolio exhibition poster museum school brand product game blog company personal business event reading customer client service users feedback'.split(
      ' '
    )
  );
  const action =
    /^(?:만들|만든|고쳐|고치|수정해|수정하|추가해|추가하|작성해|작성하|넣어|줄여|바꿔|그려|짜줘|해줘|보여|추천해|분석해|정리해|골라|알려|설명해|다듬|뭐야|뭔지|먹을까|도와|부탁|해볼|만드|개선해|개발해|제작해|구현해|설계해|있어|주세요|세워|써줘|써주|짜주|세우|요약해)/;
  const particle =
    /(?:에서도|으로는|에서는|이라는|라는|으로|에서|에게|까지|부터|처럼|이랑|에는|하고|만의|도|의|를|을|이|가|은|는|만|에|로|와|과|랑)$/;
  function terms(text, keepGeneric = false) {
    const out = new Map();
    for (let raw of String(text || '')
      .slice(0, 1600)
      .normalize('NFKC')
      .match(/[\p{L}\p{N}]+/gu) || []) {
      if (raw.length > 44 || /^[0-9]+[개건단장일시분초년월편자줄]?$/.test(raw)) continue;
      // Keep short names intact, e.g. 궤도. Strip particles from 궤도를 and 갈피에서.
      if (raw.length > 2 && !noise.has(raw.toLowerCase()) && !generic.has(raw)) {
        const stem = raw.replace(particle, '');
        if (stem.length >= 2) raw = stem;
      }
      raw = raw.replace(
        /(?:전시회?)?(?:웹사이트|홈페이지|웹페이지|사이트|모바일메뉴|프로젝트|카페|전시회|전시)$/,
        (match) => (raw.length > match.length + 1 ? '' : match)
      );
      const word = raw.toLowerCase();
      if (word.length < 2 || noise.has(word) || action.test(word) || (!keepGeneric && generic.has(word)))
        continue;
      if (!out.has(word)) out.set(word, raw);
    }
    return out;
  }

  function titleFor(ask, type) {
    if (type === '잔업') return categoryLabel(type);
    const label = categoryLabel(type);
    // A quoted project name takes priority over descriptive words before it.
    const named = String(ask || '')
      .slice(0, 800)
      .matchAll(/['"‘“「『〈《]\s*([\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,21})\s*['"’”」』〉》]/gu);
    for (const [, value] of named) {
      const name = value.trim().replace(/ +/g, ' ');
      if (name.split(' ').length <= 3 && terms(name).size) return label + ' · ' + name;
    }
    const names = [...terms(ask).values()];
    const subject = (names.length ? names : [...terms(ask, true).values()])
      .slice(0, 2)
      .join(' ')
      .slice(0, 22)
      .trim();
    return subject ? label + ' · ' + subject : label;
  }

  // Only use a short extract, and visible headings rather than HTML code.
  function extract(row) {
    // In a partly failed handoff a completed intermediate step is not a final reply.
    if (!row.doc && row.answers?.some((a) => a?.status !== 'done')) return '';
    const d = row.doc || row.answers?.at(-1)?.text || '';
    const sample = String(d).slice(0, 3200);
    if (!/<(?:!doctype|html|head|body|script|style|title)\b/i.test(sample)) return sample.slice(0, 440);
    const visible = sample
      .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
      .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ');
    return (visible.match(/<(?:title|h1)\b[^>]*>[^<]{1,120}/gi) || [])
      .map((s) => s.slice(s.indexOf('>') + 1))
      .join(' ');
  }
  const indexed = new WeakMap();
  function profile(t, originId) {
    // An open room may be viewing a past revision. Other rooms resume at the latest one.
    const first = t.turns[0],
      selected = (originId === t.id && t.turns[t.version]) || t.turns.at(-1);
    const label = t.title || '';
    const prefix = categoryKey(label.split(' · ', 1)[0]);
    const kind =
      categoryKey(t.category) || (labels.includes(prefix) ? prefix : category(first.ask, first.steps));
    const signature = [
      label,
      kind,
      t.separate,
      t.turns.length,
      first.ask,
      selected.ask,
      selected.doc,
      selected.answers?.at(-1)?.text,
      selected.answers?.some((a) => a?.status !== 'done'),
    ];
    const old = indexed.get(t);
    if (old && signature.every((value, i) => value === old.signature[i])) return old;
    const room = {
      signature,
      id: t.id,
      separate: !!t.separate,
      title: label || titleFor(first.ask, kind),
      kind,
      label: terms(label),
      first: terms(first.ask),
      selected: terms(selected.ask),
      doc: terms(extract(selected)),
      other: new Set(),
    };
    for (const r of t.turns.slice(-10)) {
      if (r === selected || r === first || r.sample) continue;
      for (const word of terms(r.ask).keys()) room.other.add(word);
    }
    indexed.set(t, room);
    return room;
  }

  function rank(room, words, type, edit, originId) {
    const count = (pool) => words.filter((k) => pool.has(k)).length;
    const title = count(room.label),
      first = count(room.first),
      selected = count(room.selected);
    const body = count(room.doc),
      prior = count(room.other);
    const direct =
      room.label.has(words[0]) || (room.first.keys().next().value === words[0] && words.length > 0);
    // A partial name like "Plum" cannot establish that Plum Relay is Plum Steps.
    const samePrefix =
      room.label.size > 1 &&
      words.length > 1 &&
      title === 1 &&
      room.label.keys().next().value === words[0] &&
      !room.label.has(words[1]) &&
      (!edit || /^[a-z]/.test(words[1])) &&
      !room.selected.has(words[1]) &&
      !room.doc.has(words[1]);
    const heading = edit && room.kind !== '잔업' && room.doc.keys().next().value === words[0] && body;
    let score = direct ? 86 : title || first ? 67 : selected ? 73 : heading ? 74 : prior ? 60 : body ? 49 : 0;
    if (score) {
      score += Math.min(16, (Math.max(title, first, selected, body) - 1) * 9);
      if (selected && (title || first)) score += 4;
      if (body && (title || first || selected)) score += 3;
      if (type === room.kind) score += 4;
      if (edit) score += 5;
      if (room.id === originId) score += 2;
      if (samePrefix) score -= 35;
    }
    return { room, score: Math.min(score, 99), current: !!(selected || body) };
  }

  function suggest(ask, steps, items, originId) {
    const q = compact(ask),
      type = category(ask, steps);
    const other = (reason, candidates = [], confidence = 'high') => ({
      category: type,
      target: '',
      title: titleFor(ask, type),
      reason,
      useContext: false,
      confidence,
      candidates,
    });
    if (!q)
      return other(
        L('질문을 입력하면 어울리는 방을 찾아요.', 'Enter a request to find a matching room.'),
        [],
        'low'
      );
    const english = englishSignals(ask);
    if (fresh.test(q) || english.fresh)
      return other(
        L(
          '새 작업으로 요청해 이전 내용을 가져오지 않아요.',
          'Starting a separate task without previous results.'
        )
      );
    const rooms = (items || [])
      .filter((t) => t?.id && !t.sample && t.turns?.length && !t.turns[0].sample)
      .map((t) => profile(t, originId));
    const origin = rooms.find((r) => r.id === originId);
    const quick =
      type === '잔업' &&
      (origin?.kind === type && !origin.separate
        ? origin
        : rooms.find((r) => r.kind === type && !r.separate));
    const words = english.ownText ? [] : [...terms(ask).keys()].slice(0, 14);
    const edit = changing.test(q) || webRevision.test(q) || english.change || english.webEdit;
    const eligible = rooms
      .map((r) => rank(r, words, type, edit, originId))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    const [best, second] = eligible;
    const choices = eligible.slice(0, 3).map((x) => ({ id: x.room.id, title: x.room.title, score: x.score }));
    function route(r, reason, context, score = 100) {
      const pick = { id: r.id, title: r.title, score };
      return {
        category: r.kind,
        target: r.id,
        title: r.title,
        reason,
        useContext: context,
        confidence: score >= 85 ? 'high' : 'medium',
        candidates: [pick, ...choices.filter((c) => c.id !== r.id)].slice(0, 3),
      };
    }
    if (english.ownText) {
      const reason = L(
        '요청에 적힌 원문을 사용하고 이전 답변은 넣지 않아요.',
        'Use the supplied text without including an earlier answer.'
      );
      return quick ? route(quick, reason, false) : other(reason);
    }
    const implicit =
      edit &&
      words.length === 0 &&
      (origin?.kind === type || type === '잔업' || (origin?.kind === '웹' && type === '디자인'));
    const tie = second && best.score - second.score < 6;
    const strong = best && best.score >= 77 && !tie && (best.room.kind !== '잔업' || type === '잔업');
    const named = strong && best.room.kind !== '잔업' && words.some((w) => best.room.label.has(w));
    if (named && best.room !== origin)
      return route(
        best.room,
        L('요청에서 기존 프로젝트 이름을 찾았어요.', 'The request names an existing project.'),
        true,
        best.score
      );
    if (tie && best.score >= 77 && words.some((w) => best.room.label.has(w) && second.room.label.has(w))) {
      return other(
        L(
          '이름이 비슷한 방이 여러 개 있어요. 기존 방을 직접 골라 이어갈 수 있어요.',
          'Several rooms have similar names. Choose a room to continue there.'
        ),
        choices,
        'low'
      );
    }
    const webEdit =
      origin?.kind === '웹' &&
      webRevision.test(q) &&
      !/(새로|신규|다른|카페|식당|회사|쇼핑몰|가게|홈페이지|사이트|프로젝트).{0,24}(?:구축|제작|만들|개발)/.test(
        q
      );
    // Edits to the visible page can omit its name. Unknown named projects must
    // not inherit that page just because their request contains "header" too.
    const localWeb =
      origin?.kind === '웹' &&
      english.webEdit &&
      (!words.length ||
        (/\b(?:the|this) (?:mobile )?(?:menu|header|footer|page|button|logo|background|sidebar)\b/i.test(
          ask
        ) &&
          !/\b(?:for|of|on|in) [\p{L}\p{N}]+/iu.test(
            ask.replace(/\b(?:on|for) (?:(?:a|my|the) )?(?:mobile|desktop|phone|small screens?)\b/gi, '')
          )));
    if (
      origin &&
      (reference.test(q) || shorten.test(q) || implicit || webEdit || english.reference || localWeb)
    ) {
      return route(origin, L('방금 보던 결과에 이어서 답해요.', 'Continue from the selected result.'), true);
    }
    if (strong) {
      const room = best.room;
      // In a catch-all room the latest reply may have nothing to do with an older match.
      const context = room.kind !== '잔업' || (best.current && words.some((w) => room.selected.has(w)));
      return route(
        room,
        context
          ? L('기존 요청과 주제가 이어져 같은 방에서 처리해요.', 'Continue the same topic in this room.')
          : L(
              '잔업방에 모으고 이전 답변은 넣지 않아요.',
              'Group this in Quick without sending the previous answer.'
            ),
        context,
        best.score
      );
    }
    if (quick)
      return route(
        quick,
        L(
          '짧은 질문은 한 방에 모으고 이전 답변은 넣지 않아요.',
          'Keep short questions together without including the previous answer.'
        ),
        false
      );
    if (choices.length)
      return other(
        L('같은 작업인지 확실하지 않아 새 방에서 시작해요.', 'No clear match. Start in a new room.'),
        choices,
        'low'
      );
    return other(
      type === '잔업'
        ? L('짧은 질문을 모을 잔업방을 만들어요.', 'Create a Quick room for short questions.')
        : L('이어지는 방이 없어 새 방에서 시작해요.', 'Start in a new room for this topic.')
    );
  }

  const api = { category, suggest, creation };
  if (typeof window !== 'undefined') window.Rooms = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
