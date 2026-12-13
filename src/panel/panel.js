'use strict';
const $ = (id) => document.getElementById(id),
  E = Engine,
  ext = typeof chrome !== 'undefined' && !!chrome.storage?.local;
const initial = {
  quote: '',
  cardTitle: '',
  plot: '',
  character: '',
  creator: '',
  url: '',
  tags: '',
  privateName: '',
  theme: 'rose',
  ratio: '4:5',
  font: 'literary',
  fontCustom: '',
  fontSize: 52,
  lineHeight: 1.5,
  align: 'center',
  quoteMode: 'original',
  shadow: false,
  customBg: '',
  ink: '',
  position: 50,
  backgroundPosition: 50,
  dim: 45,
  rights: false,
  publicOK: false,
  source: '',
  quoteOrigin: '',
  captureRows: [],
  captureBase: '',
  captureManualOrder: false,
  imageData: '',
  photoMode: 'portrait',
  photoAutoDisabled: false,
};
let s = { ...initial },
  archive = [],
  image = null,
  result = {},
  timer,
  saveTimer,
  imageToken = 0;
const fields = [
  'quote',
  'cardTitle',
  'plot',
  'character',
  'creator',
  'url',
  'privateName',
  'font',
  'fontCustom',
  'fontSize',
  'lineHeight',
  'align',
  'quoteMode',
  'shadow',
  'customBg',
  'ink',
  'position',
  'dim',
  'rights',
  'publicOK',
];
const el = (t, txt, cls) => {
  let a = document.createElement(t);
  if (txt !== undefined) a.textContent = txt;
  if (cls) a.className = cls;
  return a;
};
const store = {
  async get(k) {
    if (ext) return (await chrome.storage.local.get(k))[k];
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  },
  async set(k, v) {
    if (ext) return chrome.storage.local.set({ [k]: v });
    localStorage.setItem(k, JSON.stringify(v));
  },
};
function toast(t) {
  $('toast').textContent = t;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), 4500);
}
function persistDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(
    () =>
      store
        .set('sceneDraftV2', s)
        .catch(() => toast('임시 저장 공간을 확인해 주세요.')),
    250,
  );
}
function displayedImage() {
  return s.photoMode === 'background' ? null : image;
}

function restoreDraft(saved) {
  return {
    ...initial,
    ...saved,
    backgroundPosition:
      saved.backgroundPosition ?? saved.position ?? initial.position,
  };
}

function renderPhotoHint() {
  const hint = $('previewPhotoHint');
  hint.hidden = s.photoMode === 'background' || !!image || !s.quote.trim();
  hint.textContent = pendingAutoImage
    ? '제타 캐릭터 사진을 불러오는 중이에요.'
    : autoPhotoFailure
      ? '사진 후보를 찾았지만 불러오지 못했어요. 이미지 탭에서 다시 선택할 수 있어요.'
      : '가져온 사진이 없어요. 이미지 탭에서 사진을 선택할 수 있어요.';
}

function draw() {
  const portrait = s.photoMode !== 'background';
  for (const [id, active] of [
    ['previewPortrait', portrait],
    ['previewBackground', !portrait],
  ]) {
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', String(active));
  }
  renderPhotoHint();
  const photo = displayedImage();
  const cardTheme = E.isCardTheme(s.theme);
  const cropAxis = E.photoCropAxis(s.theme, s.ratio, photo);
  $('artTab').hidden = !portrait;
  if (!portrait && !$('art').hidden) edit('design');
  $('cardCrop').hidden = !portrait || !cardTheme;
  $('position').disabled = !cropAxis;
  $('dimRow').hidden = cardTheme || !photo;
  $('dim').disabled = $('dimRow').hidden;
  $('positionHint').textContent =
    cropAxis === 'x'
      ? '왼쪽 ↔ 오른쪽'
      : cropAxis === 'y'
        ? '위쪽 ↔ 아래쪽'
        : photo
          ? '프레임에 사진이 맞아서 잘리는 부분이 없어요.'
          : '캐릭터 사진을 표시하면 위치를 조절할 수 있어요.';
  result = E.draw($('canvas'), s, photo);
  $('dimensions').textContent = `${result.w} × ${result.h}`;
  $('warning').textContent = result.empty
    ? '먼저 대사를 선택해 주세요.'
    : !result.ok
      ? '카드에 담기엔 글이 너무 길어요. 문장이나 긴 단어를 줄여 주세요.'
      : `${Array.from(s.quote).length}자 · ${Math.round(result.fs)}px · 원문 유지`;
  for (const id of ['save', 'export', 'share']) $(id).disabled = !result.ok;
  $('fontValue').textContent = s.fontSize + 'px';
  $('fontCustomRow').hidden = s.font !== 'custom';
  $('source').textContent =
    s.quoteOrigin === 'dom'
      ? '제타에서 가져온 대화 · 기기 내 저장'
      : s.quoteOrigin === 'mixed'
        ? '제타 대화와 직접 입력 또는 보정'
        : s.quoteOrigin === 'ocr'
          ? '화면에서 읽은 대화 · 원문 확인 필요'
          : s.quote.trim()
            ? '직접 입력한 대사'
            : '대화 연결 대기 · 아직 가져온 내용 없음';
  $('copyLink').disabled = !validUrl(s.url);
  persistDraft();
}
function renderButtons() {
  const themedGroups = ['배경형', '카드형'].map((label) => {
    const group = el('div', undefined, 'themes');
    $('themes').append(el('p', label, 'muted theme-group-title'), group);
    return group;
  });
  for (const [id, t] of Object.entries(E.themes)) {
    let b = el('button', undefined, 'theme');
    b.dataset.theme = id;
    let sw = el('i', 'Aa');
    sw.style.background = `linear-gradient(135deg,${t.a},${t.b})`;
    sw.style.color = t.ink;
    b.append(sw, el('span', t.name));
    b.onclick = () => {
      s.theme = id;
      s.customBg = '';
      s.ink = '';
      sync();
      draw();
    };
    themedGroups[E.isCardTheme(id) ? 1 : 0].append(b);
  }
  for (const r of Object.keys(E.sizes)) {
    let b = el('button', r);
    b.dataset.ratio = r;
    b.onclick = () => {
      s.ratio = r;
      sync();
      draw();
    };
    $('ratios').append(b);
  }
}
function sync() {
  for (const k of fields) {
    let f = $(k);
    if (f.type === 'checkbox') f.checked = !!s[k];
    else if (k === 'customBg') f.value = s[k] || E.themes[s.theme].a;
    else if (k === 'ink') f.value = s[k] || E.themes[s.theme].ink;
    else f.value = s[k] ?? '';
  }
  document
    .querySelectorAll('[data-theme]')
    .forEach((b) => b.classList.toggle('active', b.dataset.theme === s.theme));
  document
    .querySelectorAll('[data-ratio]')
    .forEach((b) => b.classList.toggle('active', b.dataset.ratio === s.ratio));
  $('count').textContent = archive.length;
  $('imageOrigin').textContent =
    s.imageOrigin === 'screen'
      ? '화면 캡처 이미지 · 원본 파일 아님'
      : s.imageOrigin === 'original'
        ? '제타 캐릭터 이미지'
        : s.imageOrigin === 'thumbnail'
          ? '제타 캐릭터 썸네일'
          : s.imageData
            ? '불러온 이미지 · 사용 권한 확인 필요'
            : '';
}
function tab(name) {
  for (const id of ['studio', 'archive', 'discover'])
    $(id).hidden = id !== name;
  document
    .querySelectorAll('[data-tab]')
    .forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'archive') renderArchive();
  if (name === 'discover') renderTaste();
  window.scrollTo(0, 0);
}
function edit(name) {
  if (name === 'art' && s.photoMode === 'background') name = 'design';
  for (const id of ['design', 'text', 'art', 'info'])
    $(id).hidden = id !== name;
  document
    .querySelectorAll('[data-edit]')
    .forEach((b) => b.classList.toggle('active', b.dataset.edit === name));
}
const validUrl = SceneSite.profile;
const active = SceneConnection.active;
const sceneTitle = SceneSite.cardTitle;
let lastDiagnostics = {};
let editingId = '';
let artManuallyChanged = false;
let pendingAutoImage = null;
let autoPhotoFailure = '';
let photoCheck = null;
let capturedCharacters = '';
let roomContext = null;
let roomAnchorTabId = null;
let roomQuery = 0;
let roomExitPending = false;
let detachedStudio = false;
let profileVisit = null;
let closeConversationUi = () => {};
const roomRosters = new Map();
let displayedRoster = null;
let portraitWatch = null;

let armedPick = null;

function setArmedPick(pick) {
  armedPick = pick;
  for (const [button, kind, label] of [
    ['pickText', 'text', '직접 클릭 / 드래그'],
    ['pickImage', 'image', '제타 이미지 클릭해서 가져오기'],
  ]) {
    const enabled = pick?.kind === kind;
    $(button).textContent = enabled ? '선택 모드 끄기' : label;
    $(button).setAttribute('aria-pressed', String(enabled));
  }
}

async function cancelArmedPick() {
  if (!armedPick) return;
  const pick = armedPick;
  setArmedPick(null);
  await SceneConnection.cancelPick(pick);
}

function renderRoomGate() {
  if (!ext) return;
  const inRoom = !!roomContext?.room;
  const editingProfile = !!roomContext?.editingProfile;
  $('studioEditor').hidden =
    roomExitPending || !(inRoom || detachedStudio || editingProfile);
  $('roomWelcome').hidden = !$('studioEditor').hidden;
  $('roomWelcomeMessage').textContent = roomExitPending
    ? '이전 명장면을 정리하면 새 장면을 만들 수 있어요.'
    : '제타에서 대화방을 열면 명장면을 만들 수 있어요.';
  $('resolveRoomDraft').hidden = !roomExitPending;
  $('startManualScene').hidden = roomExitPending;
  for (const id of ['getVisible', 'pickText'])
    $(id).disabled = !inRoom || roomExitPending;
  const title = $('currentRoomTitle');
  title.textContent = inRoom ? roomContext.title || '' : '';
  title.hidden = !title.textContent;
  renderPortraitCandidates();
}

function portraitRoom() {
  return (
    roomContext?.room ||
    (roomContext?.editingProfile && profileVisit?.room) ||
    ''
  );
}

function rosterFor(key) {
  if (!roomRosters.has(key))
    roomRosters.set(key, { people: new Map(), status: '', profile: '' });
  return roomRosters.get(key);
}

function renderPortraitCandidates(key = portraitRoom()) {
  const list = $('imageCandidates');
  const roster = key ? rosterFor(key) : null;
  if (roster !== displayedRoster) {
    list.replaceChildren();
    displayedRoster = roster;
  }
  const people = roster ? [...roster.people.values()] : [];
  const ambiguousNames =
    people.some((item) => !item.identified) ||
    new Set(people.map((item) => item.name)).size < people.length;
  const count = ambiguousNames
    ? `확인한 인물 후보 ${people.length}개`
    : `확인한 인물 ${people.length}명`;
  const label = $('imageCandidateCount');
  if (label.textContent !== count) label.textContent = count;
  $('imageCandidateHint').hidden = !SceneSite.room(key);
  const status = $('plotArtStatus');
  status.hidden = !roster?.status;
  status.textContent = roster?.status || '';
  $('getPlotArt').hidden = !roomContext?.room;
  for (const item of people.slice(list.childElementCount)) {
    const button = el('button');
    const thumbnail = el('img');
    thumbnail.referrerPolicy = 'no-referrer';
    thumbnail.src = item.url;
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';
    button.append(thumbnail, el('span', item.name));
    button.onclick = () => {
      if (displayedRoster !== roster || roomExitPending) return;
      artManuallyChanged = true;
      importImage(item.url);
    };
    list.append(button);
  }
}

function addPortraitCandidates(key, images) {
  if (!SceneSite.room(key) && !validUrl(key)) return;
  const roster = rosterFor(key);
  for (const item of images || []) {
    const url = SceneSite.image(item?.url);
    const name = (item?.character || item?.label || '').trim();
    if (!url || !name) continue;
    const identity = JSON.stringify([
      name.normalize('NFC'),
      SceneSite.originalImage(url) || url,
    ]);
    if (!roster.people.has(identity))
      roster.people.set(identity, {
        name,
        url,
        identified: name !== '제타 이미지',
      });
  }
  if (key === portraitRoom()) renderPortraitCandidates(key);
}

function startPortraitWatch() {
  const context = roomContext;
  if (!context?.room || roomExitPending || portraitWatch?.context === context)
    return;
  const watch = { context, session: crypto.randomUUID() };
  portraitWatch = watch;
  SceneConnection.request('watch-portraits', { session: watch.session })
    .then((found) => {
      if (found.ok)
        Object.assign(watch, {
          frameId: found.frameId,
          frameTarget: found.frameTarget,
          tabId: found.tabId,
        });
      if (
        portraitWatch !== watch ||
        roomContext !== context ||
        found.room !== context.room ||
        found.tabId !== context.tabId
      ) {
        if (portraitWatch === watch) portraitWatch = null;
        if (watch.frameTarget) void SceneConnection.stopPortraitWatch(watch);
        return;
      }
      loadLinkedPortraits(context, found.meta.canonical);
      if (!found.ok) {
        portraitWatch = null;
        return;
      }
      addPortraitCandidates(context.room, found.meta.images);
    })
    .catch(() => {
      if (portraitWatch === watch) portraitWatch = null;
    });
}

function stopPortraitWatch() {
  const watch = portraitWatch;
  portraitWatch = null;
  if (watch?.frameTarget) void SceneConnection.stopPortraitWatch(watch);
}

function receivePortraits(message, sender) {
  const watch = portraitWatch;
  if (
    !watch ||
    watch.context !== roomContext ||
    roomExitPending ||
    message.version !== SceneSite.version ||
    message.session !== watch.session ||
    message.room !== watch.context.room ||
    sender.tab?.id !== watch.tabId ||
    sender.frameId !== watch.frameId ||
    !SceneSite.frame(sender.url)
  )
    return;
  addPortraitCandidates(message.room, message.images);
  return true;
}

function loadLinkedPortraits(context, canonical) {
  const profile = validUrl(canonical);
  if (!context?.room || !profile || context !== roomContext) return;
  const roster = rosterFor(context.room);
  if (roster.profile === profile) return;
  roster.profile = profile;
  SceneConnection.linkedPlotRoster(context.tabId, context.room, profile)
    .then((meta) => {
      if (meta?.canonical === profile && meta.images.length) {
        addPortraitCandidates(context.room, meta.images);
      }
    })
    .catch(() => {});
}

async function visitProfileForPortraits(room, waitForPhotos = false) {
  const tab = await active();
  if (SceneSite.room(tab.url) !== room || roomContext?.tabId !== tab.id)
    return null;
  const visit = { tabId: tab.id, room };
  profileVisit = visit;
  let meta;
  try {
    meta = await SceneConnection.openCurrentProfile(room, waitForPhotos);
  } finally {
    await refreshRoom();
    if (profileVisit === visit && roomContext?.room) profileVisit = null;
  }
  if (profileVisit !== visit || !roomContext?.editingProfile) return null;
  if (validUrl(meta?.canonical) && meta.images?.length) {
    addPortraitCandidates(room, meta.images);
  }
  return meta;
}

function unsavedScene() {
  return (
    !!s.quote.trim() &&
    !archive.some(
      (card) =>
        card.source === s.source &&
        card.quote === s.quote &&
        [...fields, 'theme', 'ratio', 'photoMode', 'imageData'].every(
          (field) =>
            field === 'publicOK' ||
            (card[field] ?? initial[field]) === (s[field] ?? initial[field]),
        ),
    )
  );
}

function showRoomExit() {
  const dialog = $('roomExit');
  if (dialog.open) return;
  $('roomExitSave').disabled = !result.ok || !!$('save').dataset.busy;
  $('roomExitStatus').hidden = result.ok;
  $('roomExitStatus').textContent = result.ok
    ? ''
    : '카드에 글이 다 들어가지 않아요. 이전 대화방에서 문장을 줄인 뒤 보관할 수 있어요.';
  dialog.showModal();
}

function finishRoomExit() {
  roomExitPending = false;
  detachedStudio = false;
  if ($('roomExit').open) $('roomExit').close();
  clearContent();
  s = { ...initial };
  $('file').value = '';
  edit('design');
  sync();
  draw();
  renderRoomGate();
  startPortraitWatch();
}

function applyRoomTab(tab) {
  const previous = roomContext;
  const room = SceneSite.room(tab?.url);
  const editingProfile =
    !!SceneSite.profile(tab?.url) &&
    profileVisit?.tabId === tab?.id &&
    (!s.source || profileVisit?.room === SceneSite.room(s.source));
  if (
    previous &&
    previous.tabId === tab?.id &&
    previous.room === room &&
    previous.editingProfile === editingProfile
  )
    return;

  const source = SceneSite.room(s.source) || previous?.room;
  const returning = room && room === source;
  const leaving =
    source &&
    !returning &&
    !editingProfile &&
    (room ||
      roomAnchorTabId === tab?.id ||
      (!previous && SceneSite.isZeta(tab?.url)));
  stopPortraitWatch();
  roomContext = { tabId: tab?.id, room, editingProfile, title: '' };
  if (room) {
    roomAnchorTabId = tab.id;
    profileVisit = null;
    detachedStudio = false;
  }
  closeConversationUi();
  closeCapture();
  void cancelArmedPick();
  if ($('frameAccess').open) $('frameAccess').close();
  if ($('saveChoice').open) $('saveChoice').close();
  $('connection').textContent = room
    ? '제타 대화방에 연결할 수 있어요.'
    : '제타 연결 대기';

  if (returning && roomExitPending) {
    roomExitPending = false;
    if ($('roomExit').open) $('roomExit').close();
  } else if (leaving && !roomExitPending) {
    if (unsavedScene()) {
      if (!s.source && source) {
        s.source = source;
        persistDraft();
      }
      roomExitPending = true;
      showRoomExit();
    } else {
      finishRoomExit();
    }
  }
  renderRoomGate();
  retryScenePhoto();
  startPortraitWatch();
}

async function refreshRoom() {
  if (!ext) return;
  const query = ++roomQuery;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (query !== roomQuery) return;
  applyRoomTab(tab);
  const context = roomContext;
  if (!context?.room || context.title) return;
  SceneConnection.roomPage(context.tabId)
    .then((meta) => {
      if (meta && roomContext === context) {
        context.title = meta.title;
        loadLinkedPortraits(context, meta.canonical);
        renderRoomGate();
      }
    })
    .catch(() => {});
}

async function captureRoomReady() {
  if (!ext) return false;
  await refreshRoom();
  const source = SceneSite.room(s.source);
  if (
    !roomExitPending &&
    roomContext?.room &&
    source &&
    roomContext.room !== source
  ) {
    if (unsavedScene()) {
      roomExitPending = true;
      renderRoomGate();
      showRoomExit();
    } else {
      finishRoomExit();
    }
  }
  return !!roomContext?.room && !roomExitPending;
}

function setupRoomGate() {
  bind('startManualScene', () => {
    detachedStudio = true;
    renderRoomGate();
    $('quote').focus();
  });
  bind('resolveRoomDraft', showRoomExit);
  bind('roomExitLater', () => $('roomExit').close());
  bind('roomExitDiscard', () => {
    if (!$('save').dataset.busy) finishRoomExit();
  });
  bind('roomExitSave', async () => {
    const controls = ['roomExitSave', 'roomExitDiscard', 'roomExitLater'];
    for (const id of controls) $(id).disabled = true;
    try {
      if ((await save()) && roomExitPending) finishRoomExit();
      else if (roomExitPending) {
        $('roomExitStatus').textContent =
          '저장하지 못했어요. 초안을 그대로 두었어요.';
        $('roomExitStatus').hidden = false;
      }
    } finally {
      for (const id of controls) $(id).disabled = false;
    }
  });
  $('roomExit').addEventListener('cancel', (event) => {
    if ($('save').dataset.busy) event.preventDefault();
  });
  const update = () => refreshRoom().catch(() => {});
  chrome.tabs.onActivated?.addListener(update);
  chrome.tabs.onUpdated?.addListener((id, change, tab) => {
    if (tab.active && (change.url || change.status === 'complete')) update();
  });
  chrome.webNavigation.onHistoryStateUpdated?.addListener(
    ({ frameId, tabId }) => {
      if (frameId === 0 && tabId === roomContext?.tabId) update();
    },
  );
  chrome.webNavigation.onCompleted?.addListener(({ frameId, tabId, url }) => {
    if (frameId && tabId === roomContext?.tabId && SceneSite.frame(url)) {
      stopPortraitWatch();
      startPortraitWatch();
    }
  });
  window.addEventListener('pagehide', stopPortraitWatch, { once: true });
  return refreshRoom();
}
const connectionMessages = {
  permission: '제타 대화 화면 접근을 허용해 주세요.',
  'missing-frame': '이 화면에 대화 프레임이 없어요.',
  loading: '제타 대화가 아직 표시되지 않았어요.',
  'outside-room': '현재 화면은 제타 대화방이 아니에요.',
};

async function ask(command, data) {
  if (!ext) throw Error('확장 프로그램으로 실행해 주세요.');
  const found = await SceneConnection.request(command, data);
  if (found.room === portraitRoom() && found.tabId === roomContext?.tabId) {
    addPortraitCandidates(found.room, found.meta?.images);
    loadLinkedPortraits(roomContext, found.meta?.canonical);
    if (found.status === 'ready') startPortraitWatch();
  }
  if (
    found.room &&
    found.room === roomContext?.room &&
    found.tabId === roomContext.tabId &&
    found.meta?.title &&
    roomContext.title !== found.meta.title
  ) {
    roomContext.title = found.meta.title;
    renderRoomGate();
  }
  $('connection').textContent =
    found.status === 'ready'
      ? '제타 대화 화면 연결됨'
      : found.meta?.profile
        ? '제타 작품 프로필 확인됨'
        : connectionMessages[found.status] || '';
  lastDiagnostics = {
    version: SceneSite.version,
    state: found.status,
    hasTitle: !!found.meta?.title,
    hasCreator: !!found.meta?.creator,
    hasProfile: !!found.meta?.canonical,
    images: found.meta?.images?.length || 0,
    ...(found.diagnostics || {}),
  };
  return command === 'meta' ? found.meta : found;
}

function canMergeMeta(meta) {
  if (!s.source || SceneSite.room(s.source) === meta.source) return true;
  if (validUrl(s.url) && validUrl(s.url) === validUrl(meta.canonical))
    return true;
  return !!(meta.profile && meta.title && meta.title === s.plot && !s.url);
}

function mergeMeta(meta) {
  if (!meta || !canMergeMeta(meta)) return 0;
  const verified = [
    ['plot', meta.title],
    ['character', meta.character],
    ['creator', meta.creator],
    ['url', validUrl(meta.canonical)],
  ].filter(([, value]) => value);
  let changed = false;
  let applied = 0;
  for (const [field, value] of verified) {
    if (s[field] && s[field] !== value && !['creator', 'url'].includes(field))
      continue;
    applied++;
    if (s[field] !== value) {
      s[field] = value;
      changed = true;
    }
  }
  if (!s.source && SceneSite.room(meta.source))
    s.source = SceneSite.room(meta.source);
  if (changed) s.publicOK = false;
  sync();
  draw();
  return applied;
}

function clearContent() {
  imageToken++;
  pendingAutoImage = null;
  autoPhotoFailure = '';
  photoCheck = null;
  image = null;
  artManuallyChanged = false;
  editingId = '';
  capturedCharacters = '';
  resetCaptureOrder();
  for (const field of [
    'quote',
    'cardTitle',
    'plot',
    'character',
    'creator',
    'url',
    'tags',
    'privateName',
    'imageData',
    'imageOrigin',
    'source',
    'quoteOrigin',
  ])
    s[field] = '';
  s.rights = false;
  s.publicOK = false;
  s.photoAutoDisabled = false;
  $('save').textContent = '보관하기';
  $('openPlotProfile').hidden = true;
  $('profileStatus').textContent =
    '크리에이터와 작품 링크는 제타의 작품 프로필에서 확인할 수 있어요.';
}

function resetCaptureOrder() {
  s.captureRows = [];
  s.captureBase = '';
  s.captureManualOrder = false;
}

function scenePortrait(rows, images) {
  const dialogue = rows.filter((row) => row.type === 'dialogue');
  const relevant = dialogue.length ? dialogue : rows;
  const names = new Set(relevant.map((row) => row.speaker).filter(Boolean));
  if (names.size > 1) return null;
  const linked = relevant.find((row) => row.image)?.image;
  if (linked) return linked;
  const candidates = (images || []).filter(
    (candidate) => candidate.character && SceneSite.image(candidate.url),
  );
  if (names.size === 1) {
    const match = candidates.find((candidate) =>
      names.has(candidate.character),
    );
    if (match || dialogue.length) return match || null;
  }
  const visibleCharacters = new Set(
    candidates.map((candidate) => candidate.character),
  );
  return visibleCharacters.size === 1 ? candidates[0] : null;
}

function canAutoPhoto(room) {
  return (
    !!room &&
    room === roomContext?.room &&
    room === SceneSite.room(s.source) &&
    !roomExitPending &&
    !!s.quote.trim() &&
    s.photoMode === 'portrait' &&
    !s.photoAutoDisabled &&
    !artManuallyChanged &&
    !s.imageData
  );
}

function applyAutoPhoto(meta, rows = s.captureRows || []) {
  const room = SceneSite.room(meta?.source);
  if (!canAutoPhoto(room)) return;
  const candidate = scenePortrait(rows, meta.images);
  if (
    !candidate ||
    autoPhotoFailure === candidate.url ||
    pendingAutoImage?.url === candidate.url
  )
    return;
  const pending = { url: candidate.url };
  pendingAutoImage = pending;
  autoPhotoFailure = '';
  renderPhotoHint();
  importImage(candidate.url, true)
    .catch(() => false)
    .then((loaded) => {
      if (pendingAutoImage !== pending) return;
      pendingAutoImage = null;
      if (!loaded && canAutoPhoto(room)) autoPhotoFailure = candidate.url;
      renderPhotoHint();
    });
}

function retryScenePhoto() {
  const context = roomContext;
  if (!ext || !canAutoPhoto(context?.room) || pendingAutoImage || photoCheck)
    return;
  const check = { draft: s };
  photoCheck = check;
  SceneConnection.request('meta')
    .then((found) => {
      if (
        photoCheck === check &&
        s === check.draft &&
        roomContext === context &&
        found.tabId === context.tabId
      )
        applyAutoPhoto(found.meta);
    })
    .catch(() => {})
    .finally(() => {
      if (photoCheck === check) photoCheck = null;
    });
}

function addRows(rows, found, manualOrder = false) {
  if (!rows?.length) return false;
  const nextRoom = SceneSite.room(found.room);
  const previousRoom = SceneSite.room(s.source);
  if (
    roomExitPending ||
    (previousRoom && previousRoom !== nextRoom) ||
    roomContext?.room !== nextRoom
  )
    return false;

  const existing = Array.isArray(s.captureRows) ? s.captureRows : [];
  const base = existing.length ? s.captureBase : s.quote;
  const preserveOrder = manualOrder || s.captureManualOrder;
  const captures = SceneSelection.merge(existing, rows, preserveOrder);
  const value = [base, ...captures.map((row) => row.text)]
    .filter(Boolean)
    .join('\n');
  if (value.length > 6000) {
    toast('선택한 글이 너무 길어요. 범위를 줄여 주세요.');
    return false;
  }

  const alreadyIncluded = s.quote === value;
  const appended = s.quote && value.startsWith(s.quote + '\n');
  s.quote = value;
  s.captureRows = captures;
  s.captureBase = base;
  s.captureManualOrder = preserveOrder;
  s.quoteOrigin = base.trim() ? 'mixed' : 'dom';
  s.source = nextRoom || s.source;
  s.publicOK = false;
  tab('studio');
  if (!s.character || s.character === capturedCharacters) {
    const names = [
      ...new Set([
        ...capturedCharacters.split(', ').filter(Boolean),
        ...rows.map((row) => row.speaker).filter(Boolean),
      ]),
    ];
    s.character = names.join(', ');
    capturedCharacters = s.character;
  }
  if (!mergeMeta(found.meta)) {
    sync();
    draw();
  }
  if (appended) $('quote').scrollTop = $('quote').scrollHeight;
  toast(
    alreadyIncluded
      ? '이미 추가한 범위예요.'
      : found.method === 'drag'
        ? '드래그한 글자를 추가했어요.'
        : '명장면을 추가했어요.',
  );
  applyAutoPhoto(found.meta, rows);
  if (!pendingAutoImage) retryScenePhoto();
  return true;
}

async function imageLoad(data) {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = data;
  });
}
async function setImage(data, origin = 'file', token = ++imageToken) {
  const incoming = await imageLoad(data);
  if (token !== imageToken) return false;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 2048 / Math.max(incoming.width, incoming.height));
  canvas.width = Math.max(1, Math.round(incoming.width * scale));
  canvas.height = Math.max(1, Math.round(incoming.height * scale));
  canvas
    .getContext('2d')
    .drawImage(incoming, 0, 0, canvas.width, canvas.height);
  const encoded = canvas.toDataURL('image/webp', 0.94);
  const next = await imageLoad(encoded);
  if (token !== imageToken) return false;
  s.imageData = encoded;
  s.imageOrigin = origin;
  s.photoAutoDisabled = false;
  autoPhotoFailure = '';
  s.rights = false;
  image = next;
  sync();
  draw();
  return true;
}

async function fromBlob(blob) {
  if (
    !/^image\/(png|jpeg|webp|avif|gif)$/i.test(blob.type) ||
    blob.size > 20 * 1024 * 1024
  ) {
    throw Error('20MB 이하의 지원되는 이미지인지 확인해 주세요.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function importImage(raw, quiet = false) {
  const rendered = SceneSite.image(raw);
  if (!rendered) return false;
  const original = SceneSite.originalImage(rendered);
  const token = ++imageToken;
  const requests =
    original && original !== rendered ? [original, rendered] : [rendered];
  for (const url of requests) {
    if (token !== imageToken) return false;
    try {
      const response = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) continue;
      const data = await fromBlob(await response.blob());
      const origin = url === original ? 'original' : 'thumbnail';
      if (!(await setImage(data, origin, token))) return false;
      if (!quiet)
        toast(
          origin === 'original'
            ? '캐릭터 이미지를 적용했어요.'
            : '표시된 캐릭터 썸네일을 적용했어요.',
        );
      return true;
    } catch {
      // A CDN may decline the unresized file, so try the already displayed URL.
    }
  }
  if (!quiet)
    toast(
      '제타 이미지 서버에서 가져오지 못했어요. 파일이나 화면 영역으로 추가할 수 있어요.',
    );
  return false;
}

async function handleContext(selection) {
  if (!selection || Date.now() - selection.time > 30000) return;
  const tab = await active().catch(() => null);
  if (tab?.id !== selection.tabId || SceneSite.room(tab.url) !== selection.room)
    return;
  await chrome.storage.session.remove('sceneContextSelection');
  if (!(await captureRoomReady())) return;
  const found = await ask('selection');
  if (found.items.length && found.room === selection.room)
    addRows(found.items, found);
  else toast('제타 대화에서 선택한 문장을 확인할 수 없어요.');
}

async function handlePick(message, sender) {
  if (
    armedPick &&
    message?.session === armedPick.session &&
    message.version === SceneSite.version &&
    sender.tab?.id === armedPick.tabId
  ) {
    if (
      message.type === 'scene-picker-cancel' &&
      sender.frameId === 0 &&
      SceneSite.room(sender.url) === armedPick.room
    ) {
      await cancelArmedPick();
      return;
    }
    if (message.type === 'scene-picker-end' && SceneSite.frame(sender.url)) {
      await cancelArmedPick();
      return;
    }
  }
  if (
    message?.type !== 'scene-pick' ||
    message.version !== SceneSite.version ||
    !SceneSite.frame(sender.url) ||
    !sender.tab?.id ||
    sender.frameId === 0
  )
    return;
  const current = await active().catch(() => null);
  if (
    current?.id !== sender.tab.id ||
    message.room !== SceneSite.room(current.url)
  )
    return;
  if (!(await captureRoomReady()) || roomContext?.room !== message.room) return;
  if (message.kind === 'text' && !message.rows?.length) return;
  if (
    armedPick?.session === message.session &&
    armedPick?.tabId === sender.tab.id
  ) {
    setArmedPick(null);
  }
  const meta = await ask('meta');
  if (
    roomExitPending ||
    message.room !== meta.source ||
    roomContext?.room !== message.room
  )
    return;
  if (message.kind === 'text')
    addRows(message.rows, {
      room: message.room,
      meta,
      method: message.method,
    });
  if (message.kind === 'image' && s.photoMode !== 'background') {
    artManuallyChanged = true;
    tab('studio');
    edit('art');
    await importImage(message.image);
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = el('textarea');
    t.value = text;
    document.body.append(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    t.remove();
    return ok;
  }
}
function shareAllowed() {
  if (!result.ok) return false;
  if (!s.publicOK || !s.plot.trim() || !s.creator.trim()) {
    edit('info');
    toast('작품 제목, 창작자 출처와 공개 가능 여부를 먼저 확인해 주세요.');
    return false;
  }
  if (displayedImage() && !s.rights) {
    edit('art');
    toast('이미지 사용·공유 권한을 먼저 확인해 주세요.');
    return false;
  }
  return true;
}
function blob() {
  return new Promise((res, rej) =>
    $('canvas').toBlob(
      (b) => (b ? res(b) : rej(Error('PNG 생성 실패'))),
      'image/png',
    ),
  );
}
function dl(b) {
  const u = URL.createObjectURL(b),
    a = el('a');
  a.href = u;
  a.download = `scene-${Date.now()}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 3000);
}
function shareText() {
  return `${E.redact(s.plot, s.privateName)} | ${E.redact(s.creator, s.privateName)}\n같은 세계관, 나만의 새로운 이야기.\n${validUrl(s.url)}`.trim();
}
function thumb() {
  const c = document.createElement('canvas'),
    src = $('canvas');
  c.width = 300;
  c.height = Math.round((300 * src.height) / src.width);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.8);
}
let archiveWrite = Promise.resolve();

function mutateArchive(transform) {
  const write = async () => {
    const saved = await store.get('sceneArchiveV2');
    const next = transform(Array.isArray(saved) ? saved : []);
    await store.set('sceneArchiveV2', next);
    archive = next;
    sync();
  };
  const queued = archiveWrite.then(() =>
    navigator.locks ? navigator.locks.request('scene-archive', write) : write(),
  );
  archiveWrite = queued.catch(() => {});
  return queued;
}

async function save(mode = 'new') {
  if (!result.ok || $('save').dataset.busy) return false;
  $('save').dataset.busy = 'true';
  try {
    const id = mode === 'replace' ? editingId : crypto.randomUUID();
    const snapshot = { ...s, id, thumb: thumb(), publicOK: false };
    const time = Date.now();
    await mutateArchive((items) => {
      const existing = items.find((card) => card.id === id);
      if (mode === 'replace' && !existing) throw Error('missing-card');
      return [
        { ...snapshot, created: existing?.created || time, updated: time },
        ...items.filter((card) => card.id !== id),
      ];
    });
    editingId = id;
    $('save').textContent = '카드 저장';
    toast(
      mode === 'replace'
        ? '기존 카드를 업데이트했어요.'
        : '새 카드로 보관했어요.',
    );
    if (roomExitPending && !unsavedScene()) finishRoomExit();
    return true;
  } catch (error) {
    toast(
      error.message === 'missing-card'
        ? '기존 카드가 없어요. 새 카드로 저장해 주세요.'
        : '보관함에 저장하지 못했어요. 저장 공간을 확인해 주세요.',
    );
    return false;
  } finally {
    delete $('save').dataset.busy;
    if (roomExitPending) $('roomExitSave').disabled = !result.ok;
  }
}

async function restore(card) {
  if (roomExitPending) {
    tab('studio');
    showRoomExit();
    return;
  }
  const token = ++imageToken;
  const restoredImage = card.imageData
    ? await imageLoad(card.imageData).catch(() => null)
    : null;
  if (token !== imageToken) return;
  pendingAutoImage = null;
  autoPhotoFailure = '';
  photoCheck = null;
  s = {
    ...restoreDraft(card),
    imageData: restoredImage ? card.imageData : '',
    publicOK: false,
  };
  image = restoredImage;
  artManuallyChanged = !!image;
  editingId = card.id;
  capturedCharacters = '';
  detachedStudio = !roomContext?.room;
  $('save').textContent = '카드 저장';
  sync();
  draw();
  renderRoomGate();
  tab('studio');
  toast('장면을 다시 열었어요.');
}

function renderArchive() {
  const root = $('cards');
  root.replaceChildren();
  const query = $('filter').value.trim().toLocaleLowerCase('ko');
  const sort = $('archiveSort').value;
  const time = (card) => card.updated || card.created || 0;
  const items = archive.filter((card) =>
    [sceneTitle(card), card.plot, card.character, card.quote, card.tags]
      .join(' ')
      .toLocaleLowerCase('ko')
      .includes(query),
  );
  items.sort((a, b) =>
    sort === 'title'
      ? sceneTitle(a).localeCompare(sceneTitle(b), 'ko')
      : sort === 'old'
        ? time(a) - time(b)
        : time(b) - time(a),
  );
  if (!items.length) {
    root.append(
      el(
        'p',
        query ? '검색 결과가 없어요.' : '보관한 명장면이 아직 없어요.',
        'notice',
      ),
    );
    return;
  }
  for (const card of items) {
    const item = el('article', undefined, 'card');
    const picture = el('img');
    if (/^data:image\/(?:png|jpeg|webp);base64,/.test(card.thumb || ''))
      picture.src = card.thumb;
    picture.alt = '저장한 명장면';
    picture.style.aspectRatio = (E.sizes[card.ratio] || E.sizes['4:5']).join(
      ' / ',
    );
    const body = el('div');
    const buttons = el('div', undefined, 'row wrap');
    body.append(
      el('strong', sceneTitle(card)),
      el('p', E.redact(card.quote, card.privateName).slice(0, 90)),
    );
    if (card.created)
      body.append(
        el('time', new Date(time(card)).toLocaleDateString('ko-KR'), 'notice'),
      );
    const actions = [['다시 보기', () => restore(card)]];
    const room = SceneSite.room(card.source);
    if (room) actions.push(['대화방 열기', () => open(room)]);
    actions.push([
      '삭제',
      async () => {
        if (!confirm('이 장면을 보관함에서 삭제할까요?')) return;
        try {
          await mutateArchive((items) =>
            items.filter((item) => item.id !== card.id),
          );
          if (editingId === card.id) {
            editingId = '';
            $('save').textContent = '보관하기';
          }
          renderArchive();
        } catch {
          toast('장면을 삭제하지 못했어요.');
        }
      },
    ]);
    for (const [name, action] of actions) {
      const button = el('button', name);
      button.onclick = action;
      buttons.append(button);
    }
    body.append(buttons);
    item.append(picture, body);
    root.append(item);
  }
}
function open(url) {
  if (ext) chrome.tabs.create({ url });
  else window.open(url, '_blank', 'noopener');
}
function renderTaste() {
  const root = $('taste');
  root.replaceChildren(el('h3', '저장한 장면에서 찾은 키워드'));
  const links = $('tasteSearchLinks');
  links.replaceChildren();
  const signals = E.taste(archive).slice(0, 8);
  $('tasteSearchHelp').textContent = signals.length
    ? '아래 검색어를 누르면 제타에서 해당 태그의 검색 결과가 열려요.'
    : '제타 검색에서 제목이나 키워드로 새 플롯을 찾아보세요.';
  if (signals.length) {
    root.append(
      el(
        'p',
        '카드에 담긴 표현을 세어 보여줘요. 같은 카드에 여러 번 나와도 한 번만 세요.',
        'notice',
      ),
    );
    const list = el('ul', undefined, 'taste-signals');
    for (const { label, count, words } of signals) {
      const row = el('li');
      row.append(
        el('strong', label + ' · 저장한 카드 ' + count + '개'),
        el('p', '단서 ' + words.slice(0, 4).join(', '), 'muted'),
      );
      list.append(row);
      const link = el('a', '#' + label + ' 검색 ↗', 'search-link');
      link.href = SceneSite.search(label);
      link.target = '_blank';
      link.rel = 'noopener';
      links.append(link);
    }
    root.append(list);
  } else {
    root.append(
      el(
        'p',
        archive.length
          ? '저장한 대사에서 아직 검색 키워드를 찾지 못했어요.'
          : '장면을 보관하면 대사에서 검색 키워드를 찾아요.',
        'notice',
      ),
    );
    const link = el('a', '제타 검색 열기 ↗', 'search-link');
    link.href = SceneSite.search();
    link.target = '_blank';
    link.rel = 'noopener';
    links.append(link);
  }
}

function bind(id, fn) {
  $(id).onclick = () =>
    Promise.resolve()
      .then(fn)
      .catch((e) => toast(e.message || '작업에 실패했어요.'));
}

// Image-only fallback. The screenshot stays in memory until the user applies a crop.
let shot = null,
  region = null,
  dragStart = null;
let screenRequest = 0;
let lastContextCrop = 0;

async function handleContextCrop(request) {
  if (
    !request ||
    request.time <= lastContextCrop ||
    Date.now() - request.time > 30000
  )
    return;
  const tab = await active().catch(() => null);
  if (
    tab?.id !== request.tabId ||
    tab.url !== request.url ||
    request.time <= lastContextCrop
  )
    return;
  lastContextCrop = request.time;
  await chrome.storage.session.remove('sceneContextCrop');
  if (s.photoMode === 'background') {
    toast('캐릭터 사진을 켠 뒤 화면 영역을 선택해 주세요.');
    return;
  }
  await openImageCrop(tab);
}

async function openImageCrop(t) {
  closeCapture();
  const request = screenRequest;
  t ??= await active();
  await cancelArmedPick();
  const [current] = await chrome.tabs.query({
    active: true,
    windowId: t.windowId,
  });
  if (request !== screenRequest) return;
  if (current?.id !== t.id || current.url !== t.url)
    throw Error('제타 탭이 바뀌었어요. 다시 시도해 주세요.');
  let data;
  try {
    data = await chrome.tabs.captureVisibleTab(t.windowId, { format: 'png' });
  } catch (error) {
    if (request !== screenRequest) return;
    if (/permission|activeTab|all_urls/i.test(error.message)) {
      $('screenAccess').showModal();
      return;
    }
    throw Error(
      '제타 화면을 캡처하지 못했어요. 화면이 표시된 뒤 다시 시도해 주세요.',
    );
  }
  const [after] = await chrome.tabs.query({
    active: true,
    windowId: t.windowId,
  });
  if (request !== screenRequest) return;
  if (after?.id !== t.id || after.url !== t.url)
    throw Error('캡처 중 탭이 바뀌었어요. 다시 시도해 주세요.');
  const next = await imageLoad(data);
  if (request !== screenRequest || s.photoMode === 'background') return;
  shot = next;
  tab('studio');
  $('screenCanvas').style.width = '100%';
  $('zoomScreen').textContent = '확대';
  region = null;
  dragStart = null;
  const c = $('screenCanvas');
  c.width = shot.width;
  c.height = shot.height;
  $('screenPicker').hidden = false;
  $('screenApply').disabled = true;
  drawShot();
  $('screenPicker').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function drawShot() {
  if (!shot) return;
  const c = $('screenCanvas'),
    ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(shot, 0, 0);
  if (region && region.w > 0 && region.h > 0) {
    ctx.fillStyle = '#0008';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(
      shot,
      region.x,
      region.y,
      region.w,
      region.h,
      region.x,
      region.y,
      region.w,
      region.h,
    );
    ctx.strokeStyle = '#e8bbd9';
    ctx.lineWidth = Math.max(2, c.width / 400);
    ctx.strokeRect(region.x, region.y, region.w, region.h);
  }
}
function screenPoint(e) {
  const c = $('screenCanvas'),
    r = c.getBoundingClientRect();
  return {
    x: Math.max(
      0,
      Math.min(c.width, Math.round(((e.clientX - r.left) * c.width) / r.width)),
    ),
    y: Math.max(
      0,
      Math.min(
        c.height,
        Math.round(((e.clientY - r.top) * c.height) / r.height),
      ),
    ),
  };
}
function crop() {
  const c = document.createElement('canvas');
  c.width = region.w;
  c.height = region.h;
  c.getContext('2d').drawImage(
    shot,
    region.x,
    region.y,
    region.w,
    region.h,
    0,
    0,
    c.width,
    c.height,
  );
  return c.toDataURL('image/png');
}
function closeCapture() {
  screenRequest++;
  if ($('screenAccess').open) $('screenAccess').close();
  shot = null;
  region = null;
  dragStart = null;
  $('screenCanvas').width = 1;
  $('screenCanvas').height = 1;
  $('screenPicker').hidden = true;
}
function screenInit() {
  const c = $('screenCanvas');
  c.onpointerdown = (e) => {
    if (!shot || e.button !== 0) return;
    e.preventDefault();
    dragStart = screenPoint(e);
    c.setPointerCapture(e.pointerId);
  };
  c.onpointermove = (e) => {
    if (!dragStart) return;
    const p = screenPoint(e);
    region = {
      x: Math.min(p.x, dragStart.x),
      y: Math.min(p.y, dragStart.y),
      w: Math.abs(p.x - dragStart.x),
      h: Math.abs(p.y - dragStart.y),
    };
    drawShot();
  };
  c.onpointerup = () => {
    dragStart = null;
    $('screenApply').disabled = !region || region.w < 8 || region.h < 8;
  };
  c.onpointercancel = () => {
    dragStart = null;
  };
  bind('closeScreen', closeCapture);
  bind('zoomScreen', () => {
    const zoom = $('screenCanvas').style.width === '180%';
    $('screenCanvas').style.width = zoom ? '100%' : '180%';
    $('zoomScreen').textContent = zoom ? '확대' : '축소';
  });
  bind('screenArt', openImageCrop);
  bind('screenApply', async () => {
    if (!shot || !region) return;
    artManuallyChanged = true;
    await setImage(crop(), 'screen');
    closeCapture();
    edit('art');
  });
}

function setupDiagnostics() {
  let scanId = 0;
  bind('diagnose', async () => {
    const button = $('diagnose');
    const box = $('diagBox');
    const opening = box.hidden;
    const requestId = ++scanId;
    box.hidden = !opening;
    button.setAttribute('aria-expanded', opening);
    button.textContent = opening ? '진단 닫기' : '연결 진단';
    if (!opening) return;
    $('copyDiag').disabled = true;
    $('diagText').textContent = '연결을 확인하고 있어요.';
    try {
      await ask('diagnostics');
    } catch (error) {
      if (requestId === scanId) $('diagText').textContent = error.message;
      return;
    }
    if (requestId !== scanId) return;
    $('diagText').textContent = JSON.stringify(lastDiagnostics, null, 2);
    $('copyDiag').disabled = false;
  });
  bind('copyDiag', async () =>
    toast(
      (await copy(JSON.stringify(lastDiagnostics, null, 2)))
        ? '진단 정보 복사 완료'
        : '복사 실패',
    ),
  );
}
async function init() {
  const d = await store.get('sceneDraftV2');
  if (d && E.themes[d.theme] && E.sizes[d.ratio]) s = restoreDraft(d);
  if (s.creator === '가상 예시' && s.plot === '겨울이 끝나기 전에') {
    clearContent();
  }
  const storedArchive = await store.get('sceneArchiveV2');
  archive = Array.isArray(storedArchive) ? storedArchive : [];
  if (s.imageData)
    try {
      image = await imageLoad(s.imageData);
    } catch {
      s.imageData = '';
    }
  renderButtons();
  sync();
  draw();
  screenInit();
  setupDiagnostics();
  document
    .querySelectorAll('[data-tab]')
    .forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
  document
    .querySelectorAll('[data-edit]')
    .forEach((b) => (b.onclick = () => edit(b.dataset.edit)));
  for (const k of fields)
    $(k).oninput = () => {
      let f = $(k);
      const startedTyping = k === 'quote' && !s.quote.trim();
      s[k] =
        f.type === 'checkbox'
          ? f.checked
          : f.type === 'range'
            ? +f.value
            : f.value;
      if (k === 'quote') {
        resetCaptureOrder();
        if (!s.source && s.quote.trim() && roomContext?.room)
          s.source = roomContext.room;
        s.quoteOrigin =
          s.quoteOrigin === 'dom' || s.quoteOrigin === 'mixed'
            ? 'mixed'
            : 'manual';
      }
      if (
        [
          'quote',
          'plot',
          'character',
          'creator',
          'url',
          'privateName',
        ].includes(k)
      ) {
        s.publicOK = false;
        $('publicOK').checked = false;
      }
      draw();
      if (startedTyping) retryScenePhoto();
    };
  bind('clear', () => {
    clearContent();
    sync();
    draw();
  });
  bind('resetBg', () => {
    s.customBg = '';
    sync();
    draw();
  });
  bind('resetInk', () => {
    s.ink = '';
    sync();
    draw();
  });
  setupCaptureUi();
  document.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      armedPick &&
      !document.querySelector('dialog[open]')
    ) {
      event.preventDefault();
      cancelArmedPick();
    }
  });
  bind('getMetaArt', async () => {
    const meta = await ask('meta');
    const room = SceneSite.room(meta.source);
    if (room && room === portraitRoom()) {
      addPortraitCandidates(room, meta.images);
      if (!pendingAutoImage && canAutoPhoto(room)) {
        autoPhotoFailure = '';
        applyAutoPhoto(meta);
      }
      if (!rosterFor(room).people.size)
        toast('현재 화면에서 찾은 인물이 없어요. 대화를 스크롤해 보세요.');
    } else if (validUrl(meta.source)) {
      const tab = await active();
      if (validUrl(tab.url) !== meta.source) return;
      const key = roomContext?.editingProfile ? portraitRoom() : meta.source;
      addPortraitCandidates(key, meta.images);
      renderPortraitCandidates(key);
    }
  });
  bind('getPlotArt', async () => {
    const room = roomContext?.room;
    const button = $('getPlotArt');
    if (!room || button.disabled || roomExitPending) return;
    const roster = rosterFor(room);
    button.disabled = true;
    roster.status = '제타 작품 프로필을 확인하고 있어요.';
    renderPortraitCandidates();
    try {
      const meta = await visitProfileForPortraits(room, true);
      roster.status = meta?.images?.length
        ? '작품 프로필에서 찾은 인물을 후보에 추가했어요.'
        : '작품 프로필에서 인물 사진을 확인하지 못했어요. 대화에서 찾은 후보는 계속 사용할 수 있어요.';
    } catch {
      roster.status =
        '작품 프로필을 가져오지 못했어요. 대화에서 찾은 후보는 계속 사용할 수 있어요.';
    } finally {
      button.disabled = false;
      renderPortraitCandidates();
    }
  });
  $('file').onchange = async () => {
    try {
      const file = $('file').files[0];
      if (file) {
        artManuallyChanged = true;
        await setImage(await fromBlob(file));
      }
    } catch (error) {
      toast(error.message || '이미지를 읽지 못했어요.');
    }
  };
  bind('removeArt', () => {
    artManuallyChanged = true;
    imageToken++;
    pendingAutoImage = null;
    autoPhotoFailure = '';
    image = null;
    s.imageData = '';
    s.imageOrigin = '';
    s.photoAutoDisabled = true;
    s.rights = false;
    sync();
    draw();
  });
  for (const [id, mode] of [
    ['previewPortrait', 'portrait'],
    ['previewBackground', 'background'],
  ]) {
    bind(id, async () => {
      const changed = s.photoMode !== mode;
      if (!changed && mode !== 'portrait') return;
      s.photoMode = mode;
      if (changed) {
        s.publicOK = false;
        $('publicOK').checked = false;
        if (mode === 'background') {
          closeCapture();
          if (pendingAutoImage) {
            imageToken++;
            pendingAutoImage = null;
          }
        }
        draw();
      }
      if (mode === 'portrait' && canAutoPhoto(roomContext?.room)) {
        autoPhotoFailure = '';
        retryScenePhoto();
      }
      if (mode === 'background' && armedPick?.kind === 'image')
        await cancelArmedPick();
    });
  }
  const saveChoice = $('saveChoice');
  bind('save', () => {
    if (!result.ok || $('save').dataset.busy) return;
    if (editingId) saveChoice.showModal();
    else return save();
  });
  bind('saveCancel', () => saveChoice.close());
  for (const [id, mode] of [
    ['saveAsNew', 'new'],
    ['saveReplace', 'replace'],
  ]) {
    bind(id, () => {
      saveChoice.close();
      return save(mode);
    });
  }
  bind('export', async () => {
    if (result.ok) {
      dl(await blob());
      toast('PNG 저장을 시작했어요.');
    }
  });
  bind('copyLink', async () => {
    const url = validUrl(s.url);
    if (!url) return;
    toast((await copy(url)) ? '작품 링크를 복사했어요.' : '복사 실패');
  });
  bind('share', async () => {
    if (!shareAllowed()) return;
    const b = await blob(),
      file = new File([b], 'scene.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: shareText() });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    dl(b);
    const ok = validUrl(s.url) && (await copy(shareText()));
    toast(
      ok
        ? 'PNG 저장 및 작품 링크 복사 완료. SNS에 첨부해 주세요.'
        : 'PNG 저장 완료. SNS에 직접 첨부해 주세요.',
    );
  });
  $('filter').oninput = renderArchive;
  $('archiveSort').onchange = renderArchive;
  if (ext) {
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
      if (message?.type === 'scene-portraits') {
        if (receivePortraits(message, sender)) respond?.(true);
      } else handlePick(message, sender).catch((error) => toast(error.message));
    });
    await setupRoomGate();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'session' && changes.sceneContextCrop?.newValue) {
        handleContextCrop(changes.sceneContextCrop.newValue).catch((error) =>
          toast(error.message),
        );
      }
      if (area === 'session' && changes.sceneContextSelection?.newValue) {
        handleContext(changes.sceneContextSelection.newValue).catch((error) =>
          toast(error.message),
        );
      }
    });
    await handleContextCrop(
      (await chrome.storage.session.get('sceneContextCrop')).sceneContextCrop,
    ).catch((error) => toast(error.message));
    await handleContext(
      (await chrome.storage.session.get('sceneContextSelection'))
        .sceneContextSelection,
    );
  }
}

function setupCaptureUi() {
  let selected = new Map();
  let visible = [];
  let current = null;
  let refreshTimer = 0;
  let manuallyOrdered = false;
  let epoch = 0;
  let refreshing = false;
  let adding = false;

  function close() {
    epoch++;
    clearInterval(refreshTimer);
    refreshTimer = 0;
    $('visiblePicker').hidden = true;
  }
  closeConversationUi = () => {
    close();
    selected.clear();
    manuallyOrdered = false;
    current = null;
    visible = [];
  };

  function renderSelected() {
    const target = $('captureSelected');
    target.replaceChildren();
    const entries = [...selected.values()];
    entries.forEach((row, index) => {
      const group = el('li');
      const label = el(
        'span',
        (row.speaker ? row.speaker + ' · ' : '') + row.text,
        'capture-selected-text',
      );
      const move = (offset, label) => {
        const button = el('button', label);
        button.type = 'button';
        button.disabled =
          index + offset < 0 || index + offset >= entries.length;
        button.onclick = () => {
          const ordered = [...selected.entries()];
          [ordered[index], ordered[index + offset]] = [
            ordered[index + offset],
            ordered[index],
          ];
          selected = new Map(ordered);
          manuallyOrdered = true;
          renderSelected();
        };
        return button;
      };
      const remove = el('button', '선택 취소');
      remove.onclick = () => {
        selected.delete(row.id);
        for (const check of $('visibleItems').querySelectorAll('input')) {
          if (check.value === row.id) check.checked = false;
        }
        renderSelected();
      };
      const actions = el('div', undefined, 'capture-selected-actions');
      actions.append(move(-1, '위로'), move(1, '아래로'), remove);
      group.append(label, actions);
      target.append(group);
    });
    target.hidden = !entries.length;
    $('addVisible').disabled = adding || !entries.length;
    $('addVisible').textContent = '선택한 문장 추가 (' + entries.length + ')';
  }

  function render(found) {
    const list = $('visibleItems');
    list.replaceChildren();
    for (const row of found.items) {
      const label = el('label', undefined, 'pickRow');
      const check = el('input');
      check.type = 'checkbox';
      check.value = row.id;
      check.checked = selected.has(row.id);
      const text = el('span');
      const kind = row.type === 'narration' ? '지문' : '대사';
      text.append(
        el('small', [row.speaker, kind].filter(Boolean).join(' · ')),
        el('span', row.text),
      );
      check.onchange = () => {
        if (check.checked) {
          selected.set(row.id, row);
          if (!manuallyOrdered) {
            selected = new Map(
              [...selected].sort(([, a], [, b]) =>
                SceneSelection.compare(a, b),
              ),
            );
          }
        } else selected.delete(row.id);
        renderSelected();
      };
      label.append(check, text);
      list.append(label);
    }
    if (!found.items.length) {
      list.append(
        el(
          'p',
          connectionMessages[found.status] ||
            '현재 보이는 대사나 지문이 없어요. 대화 영역을 스크롤한 뒤 다시 확인해 주세요.',
          'notice',
        ),
      );
    }
    $('visibleCount').textContent =
      '현재 화면 문장 ' + found.items.length + '개';
    renderSelected();
  }

  function applyScan(found, force = false) {
    applyAutoPhoto(found.meta);
    const changedRoom =
      current?.room !== found.room || current?.tabId !== found.tabId;
    if (changedRoom) {
      selected.clear();
      manuallyOrdered = false;
    }
    const keys = found.items.map((row) => [
      row.id,
      row.text,
      row.speaker,
      row.type,
    ]);
    if (
      force ||
      changedRoom ||
      current?.status !== found.status ||
      JSON.stringify(keys) !== JSON.stringify(visible)
    ) {
      visible = keys;
      render(found);
    }
    current = found;
  }

  async function refresh(force = false) {
    if (refreshing || $('visiblePicker').hidden) return;
    refreshing = true;
    const start = epoch;
    try {
      if (!(await captureRoomReady()) || epoch !== start) return;
      const found = await ask('scan');
      if (epoch === start) applyScan(found, force);
    } catch (error) {
      if (epoch !== start) return;
      selected.clear();
      current = null;
      $('visibleItems').replaceChildren(el('p', error.message, 'notice'));
      $('visibleCount').textContent = '대화 화면 연결 대기';
      renderSelected();
    } finally {
      refreshing = false;
    }
  }

  const permissionDialog = $('frameAccess');
  const permissionButton = $('frameAccessContinue');
  const permissionLater = $('frameAccessLater');
  const permissionStatus = $('frameAccessStatus');
  let permissionAction = null;

  function showAccess(found, action) {
    if (permissionDialog.open) return;
    permissionAction = { tabId: found.tabId, room: found.room, action };
    permissionStatus.hidden = true;
    permissionDialog.showModal();
  }

  permissionLater.onclick = () => permissionDialog.close();
  permissionDialog.addEventListener('close', () => {
    if (!permissionDialog.open) permissionAction = null;
  });
  permissionDialog.addEventListener('cancel', (event) => {
    if (permissionButton.disabled) event.preventDefault();
  });
  permissionButton.onclick = async () => {
    const pending = permissionAction;
    if (!pending || permissionButton.disabled) return;
    permissionButton.disabled = true;
    permissionLater.disabled = true;
    permissionStatus.hidden = true;
    try {
      // Chrome requires the permission request to begin in the user's click handler.
      const allowed = await chrome.permissions.request(
        SceneConnection.permission,
      );
      if (!allowed) {
        permissionStatus.textContent =
          'Chrome에서 허용해야 대화를 가져올 수 있어요.';
        permissionStatus.hidden = false;
        return;
      }
      permissionDialog.close();
      const activeTab = await active();
      if (
        activeTab.id !== pending.tabId ||
        SceneSite.room(activeTab.url) !== pending.room
      ) {
        toast('대화방이 바뀌었어요. 현재 대화방에서 다시 시작해 주세요.');
        return;
      }
      await pending.action();
    } catch {
      if (permissionDialog.open) {
        permissionStatus.textContent =
          'Chrome에 권한을 요청하지 못했어요. 다시 시도해 주세요.';
        permissionStatus.hidden = false;
      } else {
        toast(
          '제타 화면에 다시 연결하지 못했어요. 대화방에서 다시 시도해 주세요.',
        );
      }
    } finally {
      permissionButton.disabled = false;
      permissionLater.disabled = false;
      if (permissionDialog.open) permissionButton.focus();
    }
  };

  async function show() {
    if (!(await captureRoomReady())) return;
    await cancelArmedPick();
    const start = epoch;
    const found = await ask('scan');
    if (epoch !== start) return;
    if (found.status === 'permission') {
      close();
      showAccess(found, show);
      return;
    }
    $('visiblePicker').hidden = false;
    applyScan(found, true);
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 800);
  }
  bind('getVisible', show);
  bind('closeVisible', close);

  bind('addVisible', async () => {
    if (adding || !current || !selected.size) return;
    if (!(await captureRoomReady()) || !current || !selected.size) return;
    const tab = await active();
    if (
      tab.id !== current.tabId ||
      SceneSite.room(tab.url) !== current.room ||
      !current.room
    ) {
      await refresh(true);
      toast('대화방이 바뀌었어요. 문장을 다시 선택해 주세요.');
      return;
    }
    const rows = [...selected.values()];
    const found = current;
    adding = true;
    renderSelected();
    try {
      if (!addRows(rows, found, manuallyOrdered)) return;
      selected.clear();
      manuallyOrdered = false;
      close();
    } finally {
      adding = false;
      renderSelected();
    }
  });
  let arming = false;
  async function beginPick(kind) {
    if (arming || (kind === 'image' && s.photoMode === 'background')) return;
    if (armedPick?.kind === kind) {
      await cancelArmedPick();
      toast('선택 모드를 껐어요.');
      return;
    }
    arming = true;
    let found;
    let scannedEpoch;
    const session = crypto.randomUUID();
    try {
      if (!(await captureRoomReady())) return;
      await cancelArmedPick();
      close();
      scannedEpoch = epoch;
      found = await ask('pick', { kind, session });
    } finally {
      arming = false;
    }
    if (
      epoch !== scannedEpoch ||
      roomExitPending ||
      (kind === 'image' && s.photoMode === 'background')
    ) {
      if (found?.ok) await SceneConnection.cancelPick({ ...found, session });
      return;
    }
    if (found.status === 'permission') {
      showAccess(found, () => beginPick(kind));
      return;
    }
    if (found.ok) setArmedPick({ ...found, kind, session });
    toast(
      found.ok
        ? kind === 'text'
          ? '클릭은 단락, 드래그는 강조한 글자를 기존 장면에 추가해요. Esc로 취소할 수 있어요.'
          : '제타 화면의 이미지를 클릭하세요. Esc로 취소할 수 있어요.'
        : connectionMessages[found.status] ||
            '선택할 대화나 이미지가 아직 화면에 없어요.',
    );
  }

  bind('pickText', () => beginPick('text'));
  bind('pickImage', () => beginPick('image'));
  const profileStatus = $('profileStatus');
  const openProfileButton = $('openPlotProfile');
  let profileRoom = '';

  function showProfileResult(meta) {
    openProfileButton.hidden = true;
    profileStatus.textContent = meta.creator
      ? '작품 프로필에서 크리에이터 출처와 플롯 링크를 확인했어요.'
      : '공개 플롯 링크를 가져왔어요. 프로필에 표시된 크리에이터를 확인해 주세요.';
    toast(profileStatus.textContent);
  }

  bind('getMeta', async () => {
    await cancelArmedPick();
    const meta = await ask('meta');
    const room = SceneSite.room(meta.source);
    profileRoom = '';
    openProfileButton.hidden = true;
    if (!canMergeMeta(meta)) {
      profileStatus.textContent =
        '이 카드의 대화방 또는 같은 작품의 제타 프로필을 열어 주세요.';
      toast(profileStatus.textContent);
      return;
    }

    const count = mergeMeta(meta);
    if (meta.profile && meta.canonical) {
      showProfileResult(meta);
    } else if (room) {
      profileRoom = room;
      openProfileButton.hidden = false;
      profileStatus.textContent =
        '대화방에서 확인한 정보를 채웠어요. 크리에이터와 공유 링크를 가져오려면 아래 버튼으로 작품 프로필을 열어 주세요.';
      toast('작품 프로필에서 출처와 공유 링크를 확인할 수 있어요.');
    } else {
      profileStatus.textContent =
        '이 화면에서 작품 정보를 확인할 수 없어요. 제타 대화방이나 작품 프로필을 열어 주세요.';
      if (!count) toast(profileStatus.textContent);
    }
  });

  bind('openPlotProfile', async () => {
    if (!profileRoom || openProfileButton.disabled) return;
    const room = profileRoom;
    const draft = s;
    openProfileButton.disabled = true;
    profileStatus.textContent = '제타 작품 프로필을 확인하고 있어요.';
    try {
      const meta = await visitProfileForPortraits(room);
      if (
        s !== draft ||
        profileRoom !== room ||
        SceneSite.room(s.source) !== room
      )
        return;
      if (!meta) {
        profileStatus.textContent =
          '프로필을 자동으로 확인하지 못했어요. 제타 상단에서 작품명을 직접 눌러 프로필을 열고, 정보 가져오기를 다시 눌러 주세요.';
        return;
      }
      if (!canMergeMeta(meta)) {
        profileStatus.textContent =
          '프로필의 작품명과 카드 작품명이 달라요. 같은 작품인지 확인해 주세요.';
        return;
      }
      mergeMeta(meta);
      showProfileResult(meta);
    } finally {
      openProfileButton.disabled = false;
    }
  });
}

init().catch((error) => toast(error.message));
