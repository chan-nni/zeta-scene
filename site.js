'use strict';

var SceneSite = (() => {
  const version = '0.6.10';
  if (globalThis.SceneSite?.version === version) return globalThis.SceneSite;
  const sites = ['https://zeta-ai.io', 'https://www.zeta-ai.io'];
  const frameOrigin = 'https://frame.pingpong.ai';
  const imageOrigin = 'https://image.zeta-ai.io';
  const profileImageFamilies = ['profile-image', 'profile-image-generation'];
  const imageFamilies = [...profileImageFamilies, 'plot-cover-image'];
  const profilePattern = /^\/ko\/plots\/[a-z\d_-]+\/profile\/?$/i;
  const roomPattern = /^\/ko\/rooms\/[a-z\d_-]+\/?$/i;

  function parse(value) {
    try {
      const url = new URL(value);
      return url.username || url.password ? null : url;
    } catch {
      return null;
    }
  }

  function pageUrl(value, pattern) {
    const url = parse(value);
    if (!url || !sites.includes(url.origin) || !pattern.test(url.pathname))
      return '';
    return url.origin + url.pathname.replace(/\/$/, '');
  }

  function frame(value) {
    const url = parse(value);
    return url?.origin === frameOrigin && url.pathname === '/v2/index.html';
  }

  function image(value, families = imageFamilies) {
    const url = parse(value);
    if (
      url?.origin !== imageOrigin ||
      !families.includes(url.pathname.split('/')[1])
    )
      return '';
    url.hash = '';
    return url.href;
  }

  function originalImage(value) {
    const url = parse(image(value));
    if (
      !url ||
      [...url.searchParams.keys()].some((key) => !['w', 'q', 'f'].includes(key))
    )
      return '';
    return url.origin + url.pathname;
  }

  function search(label = '') {
    const url = new URL('/ko/search', sites[0]);
    const tag = String(label).trim().replace(/^#+/, '');
    if (tag) url.searchParams.set('keyword', '#' + tag);
    return url.href;
  }

  function cardTitle(card) {
    const shortQuote = Array.from(
      (card.quote || '').trim().replace(/\s+/g, ' '),
    );
    return (
      card.cardTitle?.trim() ||
      card.plot?.trim() ||
      (shortQuote.length > 32
        ? shortQuote.slice(0, 32).join('') + '…'
        : shortQuote.join('')) ||
      '새 장면'
    );
  }

  return {
    version,
    frameOrigin,
    imageOrigin,
    frame,
    image,
    profileImage: (value) => image(value, profileImageFamilies),
    originalImage,
    cardTitle,
    search,
    profile: (value) => pageUrl(value, profilePattern),
    room: (value) => pageUrl(value, roomPattern),
    isZeta: (value) => sites.includes(parse(value)?.origin),
  };
})();

if (typeof module !== 'undefined') module.exports = SceneSite;
