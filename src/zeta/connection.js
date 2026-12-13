'use strict';

const SceneConnection = (() => {
  const site = SceneSite;
  const permission = { origins: [site.frameOrigin + '/*'] };

  async function active() {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (!tab?.id || !site.isZeta(tab.url))
      throw Error('제타 웹사이트를 먼저 열어 주세요.');
    return tab;
  }

  async function run(tabId, target, command, args = {}) {
    const destination = { tabId, ...target };
    await chrome.scripting.executeScript({
      target: destination,
      files: ['src/zeta/site.js', 'src/zeta/capture.js'],
    });
    const [execution] = await chrome.scripting.executeScript({
      target: destination,
      func: (cmd, data, version) =>
        globalThis.__sceneCapture?.version === version
          ? globalThis.__sceneCapture.run(cmd, data)
          : null,
      args: [command, args, site.version],
    });
    return execution?.result;
  }

  async function sceneFrame(tabId) {
    const frames = await chrome.webNavigation.getAllFrames({ tabId });
    const scene =
      frames?.filter(
        (frame) =>
          frame.parentFrameId === 0 &&
          !frame.errorOccurred &&
          site.frame(frame.url),
      ) || [];
    return scene.length === 1 ? scene[0] : null;
  }

  async function matched(tab) {
    try {
      const current = await active();
      return current.id === tab.id && current.url === tab.url;
    } catch {
      return false;
    }
  }

  function roomPage(tabId) {
    return run(tabId, { frameIds: [0] }, 'top');
  }

  function linkedPlotRoster(tabId, room, profile) {
    return run(tabId, { frameIds: [0] }, 'linked-plot-roster', {
      room,
      profile,
    });
  }

  function stopPortraitWatch(watch) {
    return run(watch.tabId, watch.frameTarget, 'unwatch-portraits', {
      session: watch.session,
    }).catch(() => {});
  }

  async function request(command, data = {}) {
    const tab = await active();
    const room = site.room(tab.url);
    const target = { frameIds: [0] };

    const top = await run(tab.id, target, 'top');
    if (!top)
      throw Error('제타 화면에 연결하지 못했어요. 탭을 새로고침해 주세요.');
    const state = {
      tabId: tab.id,
      room,
      meta: { ...top, source: room || site.profile(tab.url) },
      items: [],
    };
    if (!room || !top.hasScene)
      return { ...state, status: room ? 'missing-frame' : 'outside-room' };
    if (!(await chrome.permissions.contains(permission)))
      return { ...state, status: 'permission' };

    const frame = await sceneFrame(tab.id);
    if (!frame) return { ...state, status: 'loading' };
    const frameTarget = frame.documentId
      ? { documentIds: [frame.documentId] }
      : { frameIds: [frame.frameId] };
    const response = await run(
      tab.id,
      frameTarget,
      command === 'top' ? 'scan' : command,
      { ...data, room },
    );
    if (!(await matched(tab))) {
      if (command === 'watch-portraits' && response?.ok)
        void stopPortraitWatch({
          tabId: tab.id,
          frameTarget,
          session: data.session,
        });
      throw Error('제타 탭이 바뀌었어요. 현재 대화방에서 다시 시도해 주세요.');
    }
    if (!response) return { ...state, status: 'loading' };
    if (command === 'pick' && response.ok && data.session) {
      await run(tab.id, target, 'watch-escape', {
        session: data.session,
      }).catch(() => {});
    }
    return {
      ...state,
      ...response,
      meta: { ...state.meta, images: response.images || [] },
      frameId: frame.frameId,
      frameTarget,
      status:
        response.diagnostics?.log || response.ok !== undefined
          ? 'ready'
          : 'loading',
    };
  }

  async function cancelPick(pick) {
    await Promise.allSettled([
      run(pick.tabId, pick.frameTarget, 'cancel', { session: pick.session }),
      run(pick.tabId, { frameIds: [0] }, 'cancel', { session: pick.session }),
    ]);
  }

  async function openCurrentProfile(room, waitForPhotos = false) {
    const tab = await active();
    if (!room || site.room(tab.url) !== room) return null;
    const target = { frameIds: [0] };
    const opened = await run(tab.id, target, 'open-profile', { room });
    if (!opened?.ok) return null;
    const expires = performance.now() + 6000;
    let waitUntil;
    do {
      const current = await active().catch(() => null);
      if (current?.id !== tab.id) return null;
      const profile = site.profile(current.url);
      if (profile) {
        const meta = await run(tab.id, target, 'top').catch(() => null);
        if (
          meta?.profile &&
          meta.canonical === profile &&
          (await matched(current))
        ) {
          waitUntil ??= Math.min(expires - 180, performance.now() + 2000);
          if (
            !waitForPhotos ||
            meta.images?.length ||
            performance.now() >= waitUntil
          )
            return { ...meta, source: profile };
        }
      } else if (site.room(current.url) !== room) return null;
      await new Promise((resolve) => setTimeout(resolve, 180));
    } while (performance.now() < expires);
    return null;
  }

  return {
    active,
    request,
    matched,
    roomPage,
    linkedPlotRoster,
    stopPortraitWatch,
    permission,
    cancelPick,
    openCurrentProfile,
  };
})();
