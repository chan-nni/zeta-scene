/* Reads the DOM that ZETA has already rendered in the active tab. */
(() => {
  'use strict';
  if (globalThis.__sceneCapture?.version === SceneSite.version) return;

  globalThis.__sceneCapture?.run('cancel');
  globalThis.__sceneCapture?.run('unwatch-portraits');
  const site = SceneSite;
  const logSelector = '[role="log"]';
  const messageSelector = '[data-index][data-key]';
  const textSelector = 'div.chat';
  const speakerSelector = 'span.caption1.wrap-break-word';
  const sentences = new Intl.Segmenter('ko', { granularity: 'sentence' });
  const graphemes = new Intl.Segmenter('ko', { granularity: 'grapheme' });
  let dispose = null;
  let stopWatchingEscape = null;
  let pickerSession = null;
  let watchedSession = null;
  let portraitWatch = null;

  const text = (el) => el?.textContent?.replace(/\u200b/g, '').trim() || '';
  const element = (selector, root = document) => root.querySelector(selector);
  const elements = (selector, root = document) => [
    ...root.querySelectorAll(selector),
  ];
  const rendered = (el) =>
    !!el &&
    el.getClientRects().length > 0 &&
    getComputedStyle(el).visibility === 'visible' &&
    !el.closest('[hidden],[data-scene-picker]');
  const visible = (el) => rendered(el) && !el.closest('[aria-hidden="true"]');

  function rects({ node, start, end }, bounds) {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    return [...range.getClientRects()]
      .map((rect) => ({
        left: Math.max(rect.left, bounds.left, 0),
        right: Math.min(rect.right, bounds.right, innerWidth),
        top: Math.max(rect.top, bounds.top, 0),
        bottom: Math.min(rect.bottom, bounds.bottom, innerHeight),
      }))
      .filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
  }

  function imageCandidate(img, character = '') {
    const url = site.profileImage(img.currentSrc || img.src);
    if (!url) return null;
    return {
      url,
      label: character || img.alt || '제타 이미지',
      character,
      family: new URL(url).pathname.split('/')[1],
    };
  }

  function nearSpeaker(box, label) {
    const leftGap = label.left - box.right;
    const rightGap = box.left - label.right;
    return (
      box.width >= 16 &&
      box.width <= 112 &&
      box.height >= 16 &&
      box.height <= 112 &&
      box.width / box.height >= 0.75 &&
      box.width / box.height <= 1.33 &&
      Math.abs(box.top - label.top) <= box.height &&
      ((leftGap >= -8 && leftGap <= 40) || (rightGap >= -8 && rightGap <= 40))
    );
  }

  function backgroundPortrait(node) {
    const urls = getComputedStyle(node).backgroundImage.matchAll(
      /url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)/gi,
    );
    for (const [, quoted, single, bare] of urls) {
      const url = site.image(quoted || single || bare);
      if (url) return url;
    }
    return '';
  }

  function belongsToSpeaker(node, message) {
    return (
      node.closest(messageSelector) === message && !node.closest(textSelector)
    );
  }

  function scopeSpeaker(scope, message) {
    const labels = new Map();
    for (const label of elements(speakerSelector, scope)) {
      if (belongsToSpeaker(label, message) && visible(label) && text(label))
        labels.set(text(label), label);
    }
    const portraits = elements('img', scope).flatMap((img) => {
      if (!belongsToSpeaker(img, message) || !rendered(img)) return [];
      const alt = img.alt.trim().replace(/^Profile image of\s+/i, '');
      const data = alt && imageCandidate(img, alt);
      return data ? [{ data, box: img.getBoundingClientRect() }] : [];
    });
    // One virtual response can contain several speakers with independent portraits.
    const names = new Set(portraits.map(({ data }) => data.character));
    if (labels.size > 1 || names.size > 1) return null;
    const [name, label] = labels.entries().next().value || ['', null];
    if (portraits.length) {
      const speaker = name || portraits[0].data.character;
      return {
        speaker,
        portraits: portraits.map(({ data, box }) => ({
          data: { ...data, label: speaker, character: speaker },
          box,
        })),
      };
    }
    if (!label) return { speaker: '', portraits: [] };
    const labelBox = label.getBoundingClientRect();
    const candidates = new Map();
    for (const node of elements('*', scope)) {
      if (!belongsToSpeaker(node, message)) continue;
      const box = node.getBoundingClientRect();
      if (!nearSpeaker(box, labelBox) || !rendered(node)) continue;
      const url =
        node instanceof HTMLImageElement
          ? site.image(node.currentSrc || node.src)
          : backgroundPortrait(node);
      if (!url) continue;
      candidates.set(url, {
        data: {
          url,
          label: name,
          character: name,
          family: new URL(url).pathname.split('/')[1],
        },
        box,
      });
    }
    return {
      speaker: name,
      portraits: candidates.size === 1 ? [...candidates.values()] : [],
    };
  }

  function messageSpeakers(message) {
    if (message.closest('[hidden],[aria-hidden="true"],[data-scene-picker]'))
      return [];
    const speakers = new Map();
    const inspect = (scope) => {
      if (!speakers.has(scope))
        speakers.set(scope, scopeSpeaker(scope, message));
      return speakers.get(scope);
    };
    const bubbles = elements(textSelector, message).filter(
      (bubble) =>
        bubble.closest(messageSelector) === message && visible(bubble),
    );
    if (!bubbles.length) {
      const association = inspect(message);
      return association ? [{ bubble: null, ...association }] : [];
    }
    return bubbles.map((bubble) => {
      let nearestLabel = '';
      for (
        let scope = bubble.parentElement;
        scope;
        scope = scope.parentElement
      ) {
        const association = inspect(scope);
        if (!association) break;
        if (
          nearestLabel &&
          association.speaker &&
          association.speaker !== nearestLabel
        )
          break;
        if (association.portraits.length) return { bubble, ...association };
        nearestLabel ||= association.speaker;
        if (scope === message) break;
      }
      return { bubble, speaker: nearestLabel, portraits: [] };
    });
  }

  function textSlices(nodes, bySentence) {
    let offset = 0;
    const spans = nodes.map((node) => {
      const start = offset;
      offset += node.length;
      return { node, start, end: offset };
    });
    const value = nodes.map((node) => node.data).join('');
    const segments = bySentence
      ? sentences.segment(value)
      : [{ segment: value, index: 0 }];
    return [...segments]
      .filter(({ segment }) => segment.trim())
      .map(({ segment, index }) => {
        const start = index + segment.length - segment.trimStart().length;
        const end = index + segment.trimEnd().length;
        return {
          value: value.slice(start, end),
          start,
          end,
          pieces: spans.flatMap((span) =>
            span.end > start && span.start < end
              ? [
                  {
                    node: span.node,
                    offset: span.start,
                    start: Math.max(0, start - span.start),
                    end: Math.min(span.node.length, end - span.start),
                  },
                ]
              : [],
          ),
        };
      });
  }

  function chatRows(bySentence = true) {
    const log = element(logSelector);
    if (!visible(log)) return [];
    const bounds = log.getBoundingClientRect();
    const rows = elements(messageSelector, log)
      .map((el) => ({
        el,
        index: Number(el.dataset.index),
        key: el.dataset.key,
      }))
      .filter((row) => Number.isInteger(row.index))
      .sort((a, b) => a.index - b.index);
    return rows.flatMap(({ el, index, key }) => {
      return messageSpeakers(el).flatMap(
        ({ bubble, speaker, portraits }, bubbleIndex) => {
          if (!bubble) return [];
          const profile = portraits[0]?.data;
          const paragraphs = elements(':scope > p', bubble);
          return (paragraphs.length ? paragraphs : [bubble]).flatMap(
            (paragraph, paragraphIndex) => {
              const nodes = [];
              const walker = document.createTreeWalker(
                paragraph,
                NodeFilter.SHOW_TEXT,
              );
              for (
                let node = walker.nextNode();
                node;
                node = walker.nextNode()
              ) {
                if (node.textContent && visible(node.parentElement))
                  nodes.push(node);
              }
              const runs = [];
              for (const node of nodes) {
                const type = node.parentElement.closest('em, i')
                  ? 'narration'
                  : 'dialogue';
                const last = runs.at(-1);
                if (last?.type === type) last.nodes.push(node);
                else runs.push({ type, nodes: [node] });
              }
              return runs.flatMap((run, runIndex) =>
                textSlices(run.nodes, bySentence).flatMap(
                  ({ value, start, end, pieces }) => {
                    const boxes = pieces.flatMap((piece) =>
                      rects(piece, bounds),
                    );
                    if (!boxes.length || value.length > 6000) return [];
                    const position = [bubbleIndex, paragraphIndex, runIndex];
                    const group = JSON.stringify([key, ...position]);
                    return [
                      {
                        id: JSON.stringify([group, start, end]),
                        group,
                        start,
                        end,
                        index,
                        order: [index, ...position, start],
                        type: run.type,
                        speaker,
                        text: value,
                        image: profile,
                        pieces,
                        boxes,
                        bounds,
                      },
                    ];
                  },
                ),
              );
            },
          );
        },
      );
    });
  }

  function visiblePortraits() {
    const log = element(logSelector);
    if (!visible(log)) return [];
    const bounds = log.getBoundingClientRect();
    return elements(messageSelector, log)
      .flatMap((message) =>
        messageSpeakers(message).flatMap(({ portraits }) => portraits),
      )
      .filter(
        ({ box }) =>
          box.bottom > Math.max(0, bounds.top) &&
          box.top < Math.min(innerHeight, bounds.bottom) &&
          box.right > Math.max(0, bounds.left) &&
          box.left < Math.min(innerWidth, bounds.right),
      );
  }

  function chatImages() {
    return [
      ...new Map(
        visiblePortraits().map(({ data }) => [
          JSON.stringify([data.character, data.url]),
          data,
        ]),
      ).values(),
    ];
  }

  function plotMetadata(root, profile, shown = visible) {
    const basic = element('[data-sentry-component="PlotBasic"]', root);
    const title = text(basic && element(':scope > .title1', basic));
    const creatorRow =
      basic && element('[data-sentry-component="PlotCreatorTopRow"]', basic);
    const creator = creatorRow
      ? elements('a span', creatorRow)
          .map(text)
          .find((value) => /^@[\p{L}\p{N}_.-]+$/u.test(value)) || ''
      : '';
    const cards = elements(
      '[data-sentry-component="PlotCharacterAbout"]',
      root,
    ).filter(shown);
    const characters = new Set(
      cards.map((card) => text(element('.heading2', card))).filter(Boolean),
    );
    const images = [];
    for (const card of cards) {
      for (const img of elements('img', card)) {
        const candidate = imageCandidate(img, text(element('.heading2', card)));
        if (candidate) images.push(candidate);
      }
    }
    // Both public profile layouts use named thumbnails, even without a heading.
    for (const img of elements(
      ':is([data-sentry-component="PlotCharacter"], [data-sentry-component="PlotCharacterAbout"]) img[alt]',
      root,
    )) {
      if (!shown(img)) continue;
      const name = /^Profile image of\s+(.+)$/i
        .exec(img.alt.trim())?.[1]
        .trim();
      if (!name) continue;
      characters.add(name);
      const candidate = imageCandidate(img, name);
      if (candidate) images.push(candidate);
    }
    for (const img of elements('img[alt]', root)) {
      if (!shown(img)) continue;
      const candidate = imageCandidate(img, img.alt.trim());
      if (candidate && characters.has(candidate.character))
        images.push(candidate);
    }
    const namedUrls = new Set(
      images.filter((img) => img.character).map((img) => img.url),
    );
    return {
      title,
      creator,
      character: [...characters].join(', '),
      canonical: title ? profile : '',
      tags: [
        ...new Set(
          elements('a[href*="/ko/search"]', root)
            .filter(shown)
            .map(text)
            .filter((tag) => tag.startsWith('#'))
            .map((tag) => tag.slice(1)),
        ),
      ].slice(0, 25),
      images: [
        ...new Map(
          images
            .filter((img) => img.character || !namedUrls.has(img.url))
            .map((img) => [JSON.stringify([img.character, img.url]), img]),
        ).values(),
      ],
      profile: !!title,
    };
  }

  function topMetadata() {
    const profile = site.profile(location.href);
    if (profile) return plotMetadata(document, profile);
    if (site.room(location.href)) {
      const head = element('[data-testid="chat-header-profile"]');
      const link = head?.closest('a[href]') || head?.querySelector('a[href]');
      return {
        title: visible(head) ? text(element('span.title16', head)) : '',
        canonical: visible(head) ? site.profile(link?.href) : '',
        hasScene: !!element('iframe[title="scene"]'),
      };
    }
    return {};
  }

  async function linkedPlotRoster(room, profile) {
    if (
      site.room(location.href) !== room ||
      !site.profile(profile) ||
      topMetadata().canonical !== profile
    )
      return null;
    const response = await fetch(profile, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(5000),
    });
    if (
      !response.ok ||
      !response.headers.get('content-type')?.includes('text/html')
    )
      return null;
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    if (site.room(location.href) !== room) return null;
    const meta = plotMetadata(
      template.content,
      profile,
      (node) => !!node && !node.closest('[hidden],[aria-hidden="true"]'),
    );
    return meta.profile
      ? {
          canonical: meta.canonical,
          images: meta.images.filter((image) => image.character),
        }
      : null;
  }

  function stopPortraitWatch(session) {
    if (portraitWatch && (!session || portraitWatch.session === session)) {
      portraitWatch.stop();
      portraitWatch = null;
    }
  }

  function watchPortraits(room, session) {
    if (!room || !session) return { ok: false };
    stopPortraitWatch();
    const images = chatImages();
    let last = JSON.stringify(images);
    let timer;
    let watchedLog;
    const report = () => {
      timer = undefined;
      observeLog();
      const images = chatImages();
      const signature = JSON.stringify(images);
      if (signature === last) return;
      last = signature;
      chrome.runtime
        .sendMessage({
          type: 'scene-portraits',
          version: site.version,
          room,
          session,
          images,
        })
        .catch(() => stopPortraitWatch(session));
    };
    const schedule = () => {
      if (!timer) timer = setTimeout(report, 180);
    };
    const observer = new MutationObserver(schedule);
    function observeLog() {
      const log = element(logSelector) || null;
      if (log === watchedLog) return;
      watchedLog = log;
      observer.disconnect();
      if (!log) {
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
        return;
      }
      observer.observe(log, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'srcset', 'style', 'hidden'],
      });
    }
    observeLog();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    portraitWatch = {
      session,
      stop() {
        clearTimeout(timer);
        observer.disconnect();
        window.removeEventListener('scroll', schedule, true);
        window.removeEventListener('resize', schedule);
      },
    };
    return { ok: true, images };
  }

  function openRoomProfile(room) {
    if (!room || site.room(location.href) !== room) return { ok: false };
    const heading = element('[data-testid="chat-header-profile"]');
    if (!visible(heading)) return { ok: false };
    const control =
      heading.closest('button,[role="button"],a[href]') || heading;
    if (control.matches('a') && !site.profile(control.href))
      return { ok: false };
    control.click();
    return { ok: true };
  }

  function distanceToBox(box, x, y) {
    const dx = Math.max(box.left - x, x - box.right, 0);
    const dy = Math.max(box.top - y, y - box.bottom, 0);
    return dx + dy * 4;
  }

  function characterOffset(row, overlay, x, y) {
    // The overlay absorbs pointer events; temporarily let the browser hit test the original text.
    overlay.style.pointerEvents = 'none';
    const caret = document.caretRangeFromPoint(x, y);
    overlay.style.pointerEvents = '';
    const native = row.pieces.find(
      (piece) => piece.node === caret?.startContainer,
    );
    if (
      native &&
      rects(native, row.bounds).some((box) => distanceToBox(box, x, y) < 1)
    ) {
      const i = Math.min(native.end, Math.max(native.start, caret.startOffset));
      return { offset: native.offset + i, row };
    }

    let nearest = null;
    let pieceDistance = Infinity;
    for (const piece of row.pieces) {
      for (const box of rects(piece, row.bounds)) {
        const distance = distanceToBox(box, x, y);
        if (distance < pieceDistance) {
          nearest = piece;
          pieceDistance = distance;
        }
      }
    }
    if (!nearest) return null;
    const { node, start, end, offset } = nearest;
    const value = node.data.slice(start, end);
    const stops = [
      ...Array.from(graphemes.segment(value), ({ index }) => index),
      value.length,
    ];
    const range = document.createRange();
    let best = null;
    for (const distanceFromStart of stops) {
      const i = start + distanceFromStart;
      range.setStart(node, i);
      range.collapse(true);
      const box = range.getBoundingClientRect();
      if (
        !box.height ||
        box.bottom < row.bounds.top ||
        box.top > row.bounds.bottom
      )
        continue;
      const distance =
        Math.abs(x - box.left) + Math.abs(y - (box.top + box.height / 2)) * 4;
      if (!best || distance < best.distance)
        best = { offset: offset + i, row, distance };
    }
    return best;
  }

  function cropRow(row, start, end) {
    if (start >= end) return null;
    const value = row.text.slice(start - row.start, end - row.start);
    if (!value.trim()) return null;
    return {
      ...row,
      id: JSON.stringify([row.group, start, end]),
      start,
      end,
      order: [...row.order.slice(0, -1), start],
      text: value,
      pieces: row.pieces.flatMap((piece) => {
        const left = Math.max(piece.start, start - piece.offset);
        const right = Math.min(piece.end, end - piece.offset);
        return left < right ? [{ ...piece, start: left, end: right }] : [];
      }),
    };
  }

  function sliceRows(rows, start, end) {
    if (!start || !end) return [];
    let first = rows.indexOf(start.row);
    let last = rows.indexOf(end.row);
    if (first > last || (first === last && start.offset > end.offset)) {
      [start, end] = [end, start];
      [first, last] = [last, first];
    }
    return rows.slice(first, last + 1).flatMap((row) => {
      const selection = cropRow(
        row,
        row === start.row ? start.offset : row.start,
        row === end.row ? end.offset : row.end,
      );
      return selection ? [selection] : [];
    });
  }

  function nativeSelection(rows) {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return [];
    const range = selection.getRangeAt(0);
    return rows.flatMap((row) => {
      const selected = row.pieces.filter((piece) =>
        range.intersectsNode(piece.node),
      );
      if (!selected.length) return [];
      const first = selected[0];
      const last = selected.at(-1);
      const start =
        first.node === range.startContainer
          ? Math.max(first.start, range.startOffset)
          : first.start;
      const end =
        last.node === range.endContainer
          ? Math.min(last.end, range.endOffset)
          : last.end;
      const clipped = cropRow(row, first.offset + start, last.offset + end);
      return clipped ? [publicRow(clipped)] : [];
    });
  }

  function publicRow({
    id,
    group,
    start,
    end,
    index,
    order,
    type,
    speaker,
    text,
    image,
  }) {
    return { id, group, start, end, index, order, type, speaker, text, image };
  }

  function watchEscape(session) {
    stopWatchingEscape?.();
    watchedSession = session;
    const dismiss = (event) => {
      if (event.key !== 'Escape') return;
      clear();
      chrome.runtime
        .sendMessage({
          type: 'scene-picker-cancel',
          session,
          version: site.version,
        })
        .catch(() => {});
    };
    const timeout = setTimeout(clear, 31000);
    function clear() {
      clearTimeout(timeout);
      window.removeEventListener('keydown', dismiss, true);
      stopWatchingEscape = null;
      watchedSession = null;
    }
    window.addEventListener('keydown', dismiss, true);
    stopWatchingEscape = clear;
    return { ok: true };
  }

  function scrollingBox(log) {
    for (
      let node = log?.querySelector(messageSelector) || log;
      node;
      node = node.parentElement
    ) {
      if (
        /(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY) &&
        node.scrollHeight > node.clientHeight
      )
        return node;
    }
    return document.scrollingElement;
  }

  function picker(kind, room, session) {
    dispose?.();
    let rows = kind === 'text' ? chatRows(false) : [];
    const images =
      kind === 'image'
        ? visiblePortraits().map(({ data, box }) => ({ data, boxes: [box] }))
        : [];
    let pool = kind === 'image' ? images : rows;
    if (!pool.length) return { ok: false };
    const overlay = document.createElement('div');
    overlay.dataset.scenePicker = '';
    overlay.tabIndex = -1;
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      cursor: kind === 'text' ? 'text' : 'crosshair',
      touchAction: 'none',
      userSelect: 'none',
    });
    const hint = document.createElement('div');
    const instructions =
      kind === 'image'
        ? '이미지를 클릭하세요 · Esc 취소'
        : '클릭하면 단락, 드래그하면 선택한 글자 추가 · 스크롤 가능 · Esc 취소';
    hint.textContent = instructions;
    Object.assign(hint.style, {
      position: 'absolute',
      top: '12px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '10px 12px',
      borderRadius: '10px',
      background: '#241a30',
      color: '#fff',
      pointerEvents: 'none',
      font: '14px sans-serif',
      width: 'max-content',
    });
    overlay.append(hint);
    document.documentElement.append(overlay);
    overlay.focus({ preventScroll: true });
    const stop = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const marks = document.createElement('div');
    marks.style.pointerEvents = 'none';
    overlay.prepend(marks);
    let press = null;
    let pending = false;
    let timeout;
    let animation = 0;
    const log = element(logSelector);
    const context = element('[data-testid="composer-input-box"]');
    const scrollBox = scrollingBox(log);
    const scrollEvents =
      scrollBox === document.scrollingElement ? window : scrollBox;
    const end = () => {
      clearTimeout(timeout);
      cancelAnimationFrame(animation);
      window.removeEventListener('keydown', onKey, true);
      scrollEvents?.removeEventListener('scroll', onScroll);
      overlay.remove();
      dispose = null;
      pickerSession = null;
      if (session)
        chrome.runtime
          .sendMessage({
            type: 'scene-picker-end',
            session,
            room,
            version: site.version,
          })
          .catch(() => {});
    };
    function onScroll() {
      if (pending) return;
      if (kind === 'image') {
        end();
        return;
      }
      const wasSelecting = !!press;
      press = null;
      cancelAnimationFrame(animation);
      rows = chatRows(false);
      pool = rows;
      paint([], 'block');
      hint.textContent = wasSelecting
        ? '대화 화면이 움직였어요. 다시 드래그해 주세요.'
        : instructions;
    }
    function onWheel(event) {
      if (event.ctrlKey || !scrollBox || !event.deltaY) return;
      stop(event);
      const scale =
        event.deltaMode === 1
          ? 18
          : event.deltaMode === 2
            ? scrollBox.clientHeight
            : 1;
      scrollBox.scrollTop += event.deltaY * scale;
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        stop(event);
        end();
      }
    }
    function closest(event, limit) {
      const { clientX: x, clientY: y } = event;
      const composer = context?.getBoundingClientRect();
      if (composer && distanceToBox(composer, x, y) === 0) return null;
      let target = null;
      let min = limit;
      for (const item of pool) {
        for (const rect of item.boxes) {
          const distance = distanceToBox(rect, x, y);
          if (distance <= min && (target === null || distance < min)) {
            min = distance;
            target = item;
          }
        }
      }
      return target;
    }
    function dragged(event) {
      return (
        press.dragging ||
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 3
      );
    }
    function draggedRows(event) {
      const row = closest(event, Infinity);
      if (!row) return press.lastRange;
      const point = characterOffset(row, overlay, event.clientX, event.clientY);
      if (!point) return press.lastRange;
      press.lastRange = sliceRows(rows, press.start, point);
      return press.lastRange;
    }
    function paint(boxes, mode) {
      marks.replaceChildren(
        ...boxes.map((box) => {
          const mark = document.createElement('div');
          mark.dataset.sceneHighlight = mode;
          Object.assign(mark.style, {
            position: 'absolute',
            pointerEvents: 'none',
            background: mode === 'range' ? '#d9a5ff90' : '#d9a5ff38',
            outline:
              mode === 'range' ? '1px solid #efd7ff' : '1px solid #d9a5ff',
            left: box.left + 'px',
            top: box.top + 'px',
            width: box.right - box.left + 'px',
            height: box.bottom - box.top + 'px',
          });
          return mark;
        }),
      );
    }
    const paintRange = (selected) =>
      paint(
        selected.flatMap((row) =>
          row.pieces.flatMap((piece) => rects(piece, row.bounds)),
        ),
        'range',
      );
    overlay.addEventListener('pointerdown', (event) => {
      stop(event);
      if (event.button !== 0 || pending || press) return;
      const clicked = closest(event, 5);
      const row = clicked || (kind === 'text' && closest(event, 24));
      if (!row) return;
      hint.textContent = instructions;
      press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        clicked,
        start:
          kind === 'text'
            ? characterOffset(row, overlay, event.clientX, event.clientY)
            : null,
        lastRange: [],
        dragging: false,
      };
      overlay.setPointerCapture(event.pointerId);
    });
    overlay.addEventListener('pointermove', (event) => {
      stop(event);
      if (pending) return;
      if (press && event.pointerId !== press.id) return;
      cancelAnimationFrame(animation);
      if (kind === 'text' && press && dragged(event)) press.dragging = true;
      animation = requestAnimationFrame(() => {
        if (kind === 'text' && press?.dragging) paintRange(draggedRows(event));
        else paint(closest(event, 5)?.boxes || [], 'block');
      });
    });
    overlay.addEventListener('pointerup', (event) => {
      stop(event);
      if (!press || event.pointerId !== press.id || pending) return;
      cancelAnimationFrame(animation);
      const isDrag = kind === 'text' && dragged(event);
      const row = closest(event, 5);
      const clicked = row && row === press.clicked ? row : null;
      const selected = isDrag
        ? draggedRows(event)
        : kind === 'text' && clicked
          ? [clicked]
          : [];
      const pickedImage = kind === 'image' && clicked ? clicked.data.url : '';
      press = null;
      if (!selected.length && !pickedImage) {
        paint([], 'block');
        if (isDrag)
          hint.textContent =
            '선택된 글자가 없어요. 글자 위에서 다시 드래그해 주세요.';
        return;
      }
      pending = true;
      if (isDrag) paintRange(selected);
      chrome.runtime
        .sendMessage({
          type: 'scene-pick',
          version: site.version,
          kind,
          session,
          method: isDrag ? 'drag' : 'click',
          room,
          rows: selected.map(publicRow),
          image: pickedImage,
        })
        .catch(() => {});
      // Keep the overlay through the generated click so ZETA never receives it.
      clearTimeout(timeout);
      timeout = setTimeout(end, 120);
    });
    overlay.addEventListener('pointercancel', () => {
      press = null;
      cancelAnimationFrame(animation);
      paint([], 'block');
    });
    for (const name of ['click', 'contextmenu', 'dragstart'])
      overlay.addEventListener(name, stop, true);
    window.addEventListener('keydown', onKey, true);
    overlay.addEventListener('wheel', onWheel, { passive: false });
    scrollEvents?.addEventListener('scroll', onScroll, { passive: true });
    timeout = setTimeout(end, 30000);
    dispose = end;
    pickerSession = session;
    return { ok: true };
  }

  function run(command, data = {}) {
    const isFrame = site.frame(location.href) && window !== window.top;
    if (!isFrame && !(site.isZeta(location.href) && window === window.top))
      return null;
    if (command === 'cancel') {
      if (!data.session || data.session === pickerSession) dispose?.();
      if (!data.session || data.session === watchedSession)
        stopWatchingEscape?.();
      return { ok: true };
    }
    if (command === 'watch-escape' && !isFrame)
      return watchEscape(data.session);
    if (command === 'top') return topMetadata();
    if (command === 'open-profile' && !isFrame)
      return openRoomProfile(data.room);
    if (command === 'linked-plot-roster' && !isFrame)
      return linkedPlotRoster(data.room, data.profile);
    if (!isFrame) return null;
    if (command === 'pick') return picker(data.kind, data.room, data.session);
    if (command === 'watch-portraits')
      return watchPortraits(data.room, data.session);
    if (command === 'unwatch-portraits') return stopPortraitWatch(data.session);

    const rows = chatRows();
    const result = {
      items: rows.slice(0, 150).map(publicRow),
      images: chatImages(),
      diagnostics: {
        version: site.version,
        log: visible(element(logSelector)),
        rows: rows.length,
        canvases: elements('canvas').length,
      },
    };
    if (command === 'selection') result.items = nativeSelection(rows);
    return result;
  }

  globalThis.__sceneCapture = { version: site.version, run };
})();
