'use strict';

importScripts('../zeta/site.js');

function configurePanel() {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});
}

configurePanel();

chrome.runtime.onInstalled.addListener(() => {
  configurePanel();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'scene-quote',
      title: 'SCENE에 명장면 추가',
      contexts: ['selection'],
      documentUrlPatterns: ['https://frame.pingpong.ai/v2/index.html*'],
    });
    chrome.contextMenus.create({
      id: 'scene-screen-crop',
      title: 'SCENE으로 화면 영역 선택',
      contexts: ['page', 'image', 'selection'],
      documentUrlPatterns: [
        'https://zeta-ai.io/*',
        'https://www.zeta-ai.io/*',
        'https://frame.pingpong.ai/v2/index.html*',
      ],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'scene-screen-crop') {
    if (!tab?.id || !SceneSite.isZeta(tab.url)) return;
    chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
    chrome.storage.session
      .set({
        sceneContextCrop: { tabId: tab.id, url: tab.url, time: Date.now() },
      })
      .catch(() => {});
    return;
  }
  const room = SceneSite.room(tab?.url);
  if (
    info.menuItemId !== 'scene-quote' ||
    !room ||
    !tab?.id ||
    !SceneSite.frame(info.frameUrl) ||
    !info.selectionText?.trim()
  )
    return;
  chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  chrome.storage.session
    .set({
      sceneContextSelection: {
        room,
        tabId: tab.id,
        text: info.selectionText.slice(0, 6000),
        time: Date.now(),
      },
    })
    .catch(() => {});
});
