'use strict';
const Engine = (() => {
  const themes = {
    rose: {
      name: 'Velvet Rose',
      a: '#23142c',
      b: '#793f59',
      ink: '#fff0e8',
      sub: '#e9b2c7',
      layout: 'poster',
    },
    paper: {
      name: 'Paper Letter',
      a: '#f2e9d8',
      b: '#cdbb9e',
      ink: '#392b26',
      sub: '#76604d',
      layout: 'paper',
    },
    film: {
      name: 'Cinema Noir',
      a: '#0b0e15',
      b: '#22354d',
      ink: '#f6f3ed',
      sub: '#9db5d1',
      layout: 'film',
    },
    manga: {
      name: 'Manga Cut',
      a: '#f4f1ec',
      b: '#c6c0c7',
      ink: '#20202a',
      sub: '#6a6373',
      layout: 'manga',
    },
    photo: {
      name: 'Photocard',
      a: '#221a3a',
      b: '#826699',
      ink: '#fff4fd',
      sub: '#ebc9f8',
      layout: 'photo',
    },
    jade: {
      name: 'Jade Reverie',
      a: '#112b29',
      b: '#477067',
      ink: '#f2f5df',
      sub: '#bbd4bd',
      layout: 'poster',
    },
  };
  const sizes = {
    '1:1': [1080, 1080],
    '4:5': [1080, 1350],
    '9:16': [1080, 1920],
    '16:9': [1920, 1080],
  };
  const fonts = {
    literary: '"AppleMyungjo", "Noto Serif CJK KR", "NanumMyeongjo", serif',
    modern: '"Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif',
    round:
      '"NanumSquareRound", "NanumSquare", "Apple SD Gothic Neo", sans-serif',
    classic: '"Songti SC", "UnBatang", "AppleMyungjo", serif',
    hand: '"Nanum Pen Script", "UnPen", "AppleMyungjo", cursive',
  };
  const vocab = {
    혐관: ['싫어', '귀찮', '미워', '적대', '혐관', '싸가지'],
    다정: ['다정', '괜찮', '걱정', '챙겨', '감기', '우산', '따뜻'],
    짝사랑: ['짝사랑', '몰래', '좋아', '마음', '고백'],
    집착: ['집착', '질투', '나만', '다른 사람', '내 거', '놓지'],
    재회: ['재회', '다시 만나', '기다렸', '돌아왔', '오랜만', '첫눈'],
    첫사랑: ['첫사랑', '처음부터', '처음 만', '첫눈', '고백'],
    후회: ['후회', '미안', '잘못했', '용서', '돌아와'],
    피폐: ['피폐', '이별', '절망', '상처', '눈물'],
    학원물: ['학원', '학교', '선배', '후배', '교복', '수업'],
    판타지: ['판타지', '마법', '기사', '왕국', '황제', '공작'],
    추리: ['추리', '범인', '단서', '사건', '수사'],
    로맨스: ['로맨스', '사랑', '고백', '좋아', '입맞춤'],
    BL: ['BL', '벨', '비엘'],
    GL: ['GL', '백합'],
  };
  const norm = (s) =>
    String(s || '')
      .normalize('NFKC')
      .toLowerCase();
  function taste(cards) {
    const evidence = new Map();
    for (const card of cards) {
      const text = norm(card.quote);
      for (const [label, signals] of Object.entries(vocab)) {
        const hits = signals.filter((signal) => text.includes(norm(signal)));
        if (!hits.length) continue;
        const entry = evidence.get(label) || {
          label,
          count: 0,
          words: new Set(),
        };
        entry.count++;
        hits.forEach((hit) => entry.words.add(hit));
        evidence.set(label, entry);
      }
    }
    return [...evidence.values()]
      .map((entry) => ({ ...entry, words: [...entry.words] }))
      .sort(
        (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'),
      );
  }
  function redact(s, name) {
    return name
      ? String(s || '')
          .split(name)
          .join('○○')
      : String(s || '');
  }
  function quote(s, mode) {
    s = s.trim();
    if (
      mode === 'paired' &&
      s &&
      !/^[“”‘’"'「『]/u.test(s) &&
      !/[“”‘’"'」』]$/u.test(s)
    )
      return `“${s}”`;
    return s;
  }
  function wrap(ctx, text, max) {
    const lines = [];
    let fitsWidth = true;
    for (const paragraph of text.split(/\r\n?|\n/u)) {
      let line = '';
      for (const segment of paragraph.match(/\s*\S+/gu) || []) {
        const next = line ? line + segment : segment.trimStart();
        if (line && ctx.measureText(next).width > max) {
          if (ctx.measureText(line).width > max) fitsWidth = false;
          lines.push(line);
          line = segment.trimStart();
        } else {
          line = next;
        }
      }
      if (ctx.measureText(line).width > max) fitsWidth = false;
      lines.push(line);
    }
    return { lines, fitsWidth };
  }
  const cardFrames = {
    film: { inset: 0.07, photoBottom: 0.477, wideRight: 0.475 },
    manga: { inset: 0.062, photoBottom: 0.45, wideRight: 0.445 },
    photo: { inset: 0.087, photoBottom: 0.51, wideRight: 0.45 },
  };
  function isCardTheme(theme) {
    return !!cardFrames[themes[theme]?.layout];
  }
  function fittedPhoto(img, width, height) {
    const scale = Math.max(width / img.width, height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    return { w, h, axis: w - width > 1 ? 'x' : h - height > 1 ? 'y' : '' };
  }
  function cover(ctx, img, picture, position, adaptive) {
    const { x, y, width, height } = picture;
    const photo = fittedPhoto(img, width, height);
    const axis = adaptive ? photo.axis : 'y';
    const offset = Math.max(0, Math.min(100, position ?? 50)) / 100;
    const left = x + (width - photo.w) * (axis === 'x' ? offset : 0.5);
    const top = y + (height - photo.h) * (axis === 'y' ? offset : 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.drawImage(img, left, top, photo.w, photo.h);
    ctx.restore();
  }
  function geometry(w, h, layout, hasImage) {
    const frame = cardFrames[layout];
    const box = (left, top, right, bottom) => ({
      x: w * left,
      y: h * top,
      width: w * (right - left),
      height: h * (bottom - top),
    });
    if (!frame)
      return {
        picture: hasImage ? box(0, 0, 1, 1) : null,
        header: box(0.1, 0.045, 0.9, 0.095),
        quote: box(0.1, hasImage ? 0.39 : 0.19, 0.9, 0.81),
        footer: box(0.1, 0.84, 0.9, 0.955),
      };
    if (hasImage && w > h)
      return {
        picture: box(frame.inset, 0.08, frame.wideRight, 0.92),
        header: box(0.53, 0.082, 0.945, 0.157),
        quote: box(0.53, 0.194, 0.945, 0.795),
        footer: box(0.53, 0.829, 0.945, 0.95),
      };
    return {
      picture: hasImage
        ? box(frame.inset, 0.128, 1 - frame.inset, frame.photoBottom)
        : null,
      header: box(0.1, 0.048, 0.9, 0.101),
      quote: box(
        frame.inset,
        hasImage ? frame.photoBottom + 0.026 : 0.174,
        1 - frame.inset,
        0.811,
      ),
      footer: box(0.1, 0.84, 0.9, 0.955),
    };
  }

  function photoCropAxis(theme, ratio, img) {
    if (!img || !isCardTheme(theme)) return '';
    const [w, h] = sizes[ratio];
    const { width, height } = geometry(
      w,
      h,
      themes[theme].layout,
      true,
    ).picture;
    return fittedPhoto(img, width, height).axis;
  }

  function draw(c, s, img) {
    const t = themes[s.theme];
    const [w, h] = sizes[s.ratio];
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const m = Math.round(Math.min(w, h) * 0.072);
    const a = s.customBg || t.a;
    const ink = s.ink || t.ink;
    const sub = t.sub;
    const layout = t.layout;
    const framed = isCardTheme(s.theme);
    const spaces = geometry(w, h, layout, !!img);
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, a);
    g.addColorStop(1, t.b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (img) {
      const pic = spaces.picture;
      if (layout === 'photo') {
        ctx.fillStyle = '#fff4ed';
        const mat = Math.min(w, h) * 0.011;
        ctx.fillRect(
          pic.x - mat,
          pic.y - mat,
          pic.width + mat * 2,
          pic.height + mat * 2,
        );
      }
      const position = framed
        ? s.position
        : (s.backgroundPosition ?? s.position);
      cover(ctx, img, pic, position, framed);
      if (framed) {
        ctx.strokeStyle = layout === 'manga' ? '#24202b' : sub + '8a';
        ctx.lineWidth = layout === 'manga' ? 5 : 2;
        ctx.strokeRect(pic.x, pic.y, pic.width, pic.height);
      } else {
        const shade = ctx.createLinearGradient(0, 0, 0, h);
        shade.addColorStop(0, a + '22');
        shade.addColorStop(
          0.32,
          a +
            Math.round(s.dim * 2.55)
              .toString(16)
              .padStart(2, '0'),
        );
        shade.addColorStop(1, a + 'f5');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, w, h);
      }
    } else if (!framed) {
      ctx.strokeStyle = sub + '30';
      ctx.lineWidth = 2;
      for (let j = 0; j < 7; j++) {
        ctx.beginPath();
        ctx.ellipse(
          w * 0.83,
          h * 0.11,
          w * (0.13 + j * 0.035),
          h * (0.09 + j * 0.021),
          -0.6,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
      for (let j = 0; j < 5; j++) {
        const x = w * (0.1 + j * 0.22),
          y = h * (0.35 + Math.sin(j * 2) * 0.15),
          r = w * 0.24;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, sub + '20');
        glow.addColorStop(1, sub + '00');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
      }
    }

    ctx.strokeStyle = sub + '88';
    ctx.lineWidth = layout === 'manga' ? 3 : 1.5;
    ctx.strokeRect(m * 0.48, m * 0.48, w - m * 0.96, h - m * 0.96);
    if (layout === 'paper') {
      ctx.strokeStyle = sub + '60';
      ctx.strokeRect(m * 0.6, m * 0.6, w - m * 1.2, h - m * 1.2);
    }

    const header = spaces.header;
    const headX = header.x + header.width / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = sub;
    ctx.font = '600 23px sans-serif';
    ctx.fillText(
      'S C E N E   /   M Y   S T O R Y',
      headX,
      header.y + header.height / 2,
      header.width,
    );

    const body = spaces.quote;
    if (framed) {
      ctx.beginPath();
      ctx.roundRect(
        body.x,
        body.y,
        body.width,
        body.height,
        layout === 'manga' ? 3 : 13,
      );
      ctx.fillStyle = layout === 'manga' ? '#fffdf4a0' : '#08070e50';
      ctx.fill();
      ctx.strokeStyle = sub + (layout === 'manga' ? '90' : '44');
      ctx.lineWidth = layout === 'manga' ? 3 : 1.5;
      ctx.stroke();
    }

    const raw = redact(s.quote, s.privateName);
    const content =
      quote(raw, s.quoteMode) || '마음에 남은 문장을 선택해 주세요.';
    const decor = s.quoteMode === 'decor';
    const padX = framed ? Math.min(44, body.width * 0.058) : 0;
    const padY = framed ? Math.min(20, body.height * 0.04) : 10;
    const width = body.width - padX * 2;
    const height = body.height - padY * 2;
    const decorationSize = decor ? Math.min(62, Math.floor(height * 0.135)) : 0;
    const ornamentSpace = decor ? decorationSize + 7 : 0;
    let fs = Math.max(20, Number(s.fontSize) || 52);
    let lh, lines, fits;
    const family =
      s.font === 'custom'
        ? s.fontCustom
          ? '"' + s.fontCustom.replace(/["\\]/g, '') + '", sans-serif'
          : 'sans-serif'
        : fonts[s.font] || fonts.literary;
    for (;;) {
      ctx.font = fs + 'px ' + family;
      lh = fs * (Number(s.lineHeight) || 1.5);
      const wrapped = wrap(ctx, content, width);
      lines = wrapped.lines;
      fits =
        wrapped.fitsWidth && lines.length * lh + 2 * ornamentSpace <= height;
      if (fits || fs <= 20) break;
      fs = Math.max(20, fs - 2);
    }
    const blockHeight = Math.min(height, lines.length * lh + 2 * ornamentSpace);
    const blockY = body.y + (body.height - blockHeight) / 2;
    const textY = blockY + ornamentSpace;
    const textHeight = Math.max(0, blockHeight - 2 * ornamentSpace);
    const ok = fits && !!raw.trim();
    const cx = body.x + body.width / 2;
    if (decor) {
      ctx.font = 'bold ' + decorationSize + 'px Georgia, serif';
      ctx.fillStyle = sub;
      for (const [mark, center] of [
        ['“', blockY + decorationSize / 2],
        ['”', blockY + blockHeight - decorationSize / 2],
      ]) {
        // Center the actual glyph, since opening and closing marks have different baselines.
        ctx.textBaseline = 'alphabetic';
        const {
          actualBoundingBoxAscent: ascent,
          actualBoundingBoxDescent: descent,
        } = ctx.measureText(mark);
        ctx.fillText(mark, cx, center + (ascent - descent) / 2, width);
      }
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(body.x + padX, textY, width, textHeight);
    ctx.clip();
    ctx.font = fs + 'px ' + family;
    ctx.fillStyle = ink;
    ctx.textAlign = s.align;
    ctx.textBaseline = 'middle';
    if (s.shadow) {
      ctx.shadowColor = '#000a';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
    }
    const x =
      s.align === 'left'
        ? body.x + padX
        : s.align === 'right'
          ? body.x + body.width - padX
          : cx;
    let y = textY + lh / 2;
    for (const line of lines) {
      if (y > textY + textHeight) break;
      ctx.fillText(line, x, y);
      y += lh;
    }
    ctx.restore();

    const footer = spaces.footer;
    const footX = footer.x + footer.width / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.strokeStyle = sub + '88';
    ctx.beginPath();
    ctx.moveTo(footX - footer.width * 0.095, footer.y);
    ctx.lineTo(footX + footer.width * 0.095, footer.y);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.font = '500 29px sans-serif';
    ctx.fillText(
      redact(s.plot || '나의 명장면', s.privateName),
      footX,
      footer.y + footer.height * 0.31,
      footer.width,
    );
    ctx.fillStyle = sub;
    ctx.font = '22px sans-serif';
    const credit = redact(
      [s.character, s.creator].filter(Boolean).join('  /  '),
      s.privateName,
    );
    if (credit)
      ctx.fillText(
        credit,
        footX,
        footer.y + footer.height * 0.58,
        footer.width,
      );
    ctx.font = 'italic bold 34px Georgia';
    ctx.textAlign = 'right';
    ctx.fillText('scene.', w - m * 0.8, h - m * 0.77);
    return { ok, w, h, fs, empty: !raw.trim() };
  }
  return {
    themes,
    sizes,
    fonts,
    taste,
    redact,
    quote,
    draw,
    isCardTheme,
    photoCropAxis,
  };
})();
if (typeof module !== 'undefined') module.exports = Engine;
