"""Canvas layout acceptance using Chromium drawing metrics and non-personal test art."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

with sync_playwright() as p:
    binary = os.environ.get("CHROMIUM_BIN")
    browser = p.chromium.launch(headless=True, **({"executable_path": binary} if binary else {}))
    try:
        page = browser.new_page(viewport={"width": 1260, "height": 1050})
        page.set_content("""<!doctype html><html lang="ko"><meta charset="utf-8">
        <style>
          body { margin: 20px; background: #141218; color: #fff7fa; font: 15px sans-serif; }
          main { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
          figure { margin: 0; } figcaption { padding: 5px; }
          canvas { display: block; width: 100%; height: auto; max-height: 470px; object-fit: contain; }
        </style><main></main>""")
        page.add_script_tag(path=ROOT / "src/core/engine.js")
        stats = page.evaluate("""() => {
          const source = document.createElement('canvas');
          source.width = 600; source.height = 720;
          const art = source.getContext('2d');
          const wash = art.createLinearGradient(0, 0, 600, 720);
          wash.addColorStop(0, '#719ab4'); wash.addColorStop(1, '#173449');
          art.fillStyle = wash; art.fillRect(0, 0, 600, 720);
          art.fillStyle = '#a7cdd9'; art.beginPath(); art.arc(305, 242, 122, 0, Math.PI*2); art.fill();
          art.fillStyle = '#e1bdb0'; art.beginPath(); art.ellipse(300, 329, 83, 110, -0.19, 0, Math.PI*2); art.fill();
          art.fillStyle = '#334e68'; art.beginPath(); art.ellipse(310, 605, 223, 224, -0.19, 0, Math.PI*2); art.fill();

          const line = ['창문을 열면 저 멀리 열차가 지나가요.', '하지만 오늘은 조금 더 머물고 싶어요.',
            '바람이 잠잠해질 때까지 여기 앉아요.', '따뜻한 차를 한 잔 더 따를게요.'];
          const results = [];
          const amid = (a, b) => a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h;
          function drawCheck(theme, ratio, options) {
            const card = document.createElement('canvas');
            const ctx = card.getContext('2d');
            let candidateClip, imageClip, photoPosition;
            const ink = [];
            const rect = ctx.rect.bind(ctx), draw = ctx.drawImage.bind(ctx), fill = ctx.fillText.bind(ctx);
            ctx.rect = (x,y,w,h) => { candidateClip = {x,y,w,h}; rect(x,y,w,h); };
            ctx.drawImage = (...args) => {
              imageClip = candidateClip;
              photoPosition = {x: args[1], y: args[2]};
              draw(...args);
            };
            ctx.fillText = (value,x,y,max) => {
              const l = ctx.measureText(value);
              const w = Math.min(max || Infinity,l.width);
              ink.push({value, x: x - (ctx.textAlign==='center' ? w/2 : ctx.textAlign==='right' ? w : 0),
                y: y - l.actualBoundingBoxAscent, w, h: l.actualBoundingBoxAscent+l.actualBoundingBoxDescent });
              if (max === undefined) fill(value,x,y); else fill(value,x,y,max);
            };
            const state = {theme,ratio,font:'literary',fontSize:56,lineHeight:1.55,align:'center',
              quoteMode:'decor', position:45, dim:45, plot:'달빛 우체국', character:'윤서',
              creator:'@fiction', quote:line.join('\\n'), ...options};
            const photo = state.withoutImage ? null : (state.sourceImage || source);
            const result = Engine.draw(card, state, photo);
            if (state.preview && ['4:5','16:9'].includes(ratio)) {
              const figure=document.createElement('figure');
              const label=document.createElement('figcaption');
              label.textContent=Engine.themes[theme].name+' / '+ratio;
              figure.append(label,card);
              document.querySelector('main').append(figure);
            }
            const opening = ink.find(op=>op.value==='“'), closing = ink.find(op=>op.value==='”');
            const content = ink.filter(op => !['“','”','달빛 우체국','윤서  /  @fiction','scene.'].includes(op.value) && !op.value.startsWith('S C E N E'));
            return {ratio,theme,...result, imageClip, photoPosition, lines:content.map(item=>item.value),
              cropAxis: Engine.photoCropAxis(theme, ratio, photo),
              overlap: !!imageClip && ink.some(op=>amid(op,imageClip)),
              inBounds: ink.every(op=>op.x>=0 && op.x+op.w<=result.w && op.y>=0 && op.y+op.h<=result.h),
              ornament: !!opening && !!closing && content.length > 0 &&
                opening.y+opening.h <= Math.min(...content.map(op=>op.y)) &&
                closing.y >= Math.max(...content.map(op=>op.y+op.h)),
              masked: !ink.some(op=>op.value.includes('비공개이름')) &&
                ink.some(op=>op.value.includes('○○'))};
          }
          for (const theme of ['film','manga','photo']) {
            for (const ratio of ['4:5','16:9','1:1','9:16'])
              results.push(drawCheck(theme,ratio,{preview:true}));
          }
          for (const theme of ['film','manga','photo','rose']) {
            results.push(drawCheck(theme,'16:9',{withoutImage:true, quote:'비공개이름에게 편지를 썼어요.', privateName:'비공개이름'}));
          }
          const crop = [];
          const square = document.createElement('canvas');
          square.width = square.height = 600;
          for (const theme of ['film','manga','photo']) {
            for (const ratio of ['4:5','16:9']) {
              const near = drawCheck(theme,ratio,{position:0, sourceImage: square});
              const far = drawCheck(theme,ratio,{position:100, sourceImage: square});
              crop.push({ratio, axis:near.cropAxis, near:near.photoPosition, far:far.photoPosition});
            }
          }
          const clip = results[0].imageClip;
          const fitted = document.createElement('canvas');
          fitted.width = Math.round(clip.w);
          fitted.height = Math.round(clip.h);
          const exact = ['4:5','16:9'].map(ratio => Engine.photoCropAxis('rose', ratio, square));
          exact.push(Engine.photoCropAxis('film','4:5',fitted));
          const background = [0, 100].map(position =>
            drawCheck('rose','4:5',{position, backgroundPosition:25}).photoPosition);
          const legacyBackground = drawCheck('rose','4:5',{position:25}).photoPosition;
          const paragraphs = ['조심스럽게 문을 열고 가볍게 포옹하고는 겉옷을 입혀 주었다.',
            '“저녁에는 바람이 불어서 따뜻하게 입고 가는 게 좋아요.”'];
          const wraps = [];
          for (const theme of Object.keys(Engine.themes)) {
            for (const ratio of Object.keys(Engine.sizes)) {
              for (const withoutImage of [true,false]) {
                wraps.push(drawCheck(theme,ratio,{withoutImage,fontSize:80,quote:paragraphs.join('\\n\\n')}));
              }
            }
          }
          const longWord = '긴단어를'.repeat(7);
          return {results, crop, exact, background, legacyBackground, wraps, paragraphs, longWord,
            squeezed:drawCheck('film','16:9',{fontSize:80,quote:longWord}),
            tooWide:drawCheck('film','16:9',{quote:'한'.repeat(150)}).ok,
            tooLong:drawCheck('photo','16:9',{quote:'매우 긴 글의 생략 방지 확인 '.repeat(300)}).ok};
        }""")
        assert len(stats["results"]) == 16
        for entry in stats["results"]:
            assert entry["ok"] and not entry["overlap"] and entry["inBounds"] and entry["ornament"], entry
            assert entry.get("imageClip") or entry["masked"], entry
        framed = [e for e in stats["results"] if e.get("imageClip") and e["ratio"] == "16:9"]
        assert len({e["imageClip"]["w"] for e in framed}) == 3
        for case in stats["crop"]:
            axis = "x" if case["ratio"] == "16:9" else "y"
            fixed = "y" if axis == "x" else "x"
            assert case["axis"] == axis, case
            assert case["near"][axis] > case["far"][axis] and case["near"][fixed] == case["far"][fixed], case
        assert stats["exact"] == ["", "", ""]
        assert stats["background"] == [stats["legacyBackground"]] * 2
        assert len(stats["wraps"]) == 48
        for entry in stats["wraps"]:
            assert entry["ok"], entry
            lines = entry["lines"]
            assert lines.count("") == 1, entry
            paragraph_break = lines.index("")
            assert " ".join(lines[:paragraph_break]) == stats["paragraphs"][0], entry
            assert " ".join(lines[paragraph_break + 1:]) == stats["paragraphs"][1], entry
            assert any("겉옷을" in line for line in lines), entry
        assert stats["squeezed"]["ok"] and stats["squeezed"]["fs"] < 80
        assert stats["squeezed"]["lines"] == [stats["longWord"]]
        assert stats["tooWide"] is False
        assert stats["tooLong"] is False
        if os.environ.get("SCENE_LAYOUT_QA_PREVIEW"):
            page.screenshot(path=os.environ["SCENE_LAYOUT_QA_PREVIEW"], full_page=True)
        print("PASS: 12 framed-theme ratio combinations and four text-only cards; image/text isolation, two ornaments, name hiding, overflow prevention, crop direction across six wide/vertical cards, equal aspect, and legacy background crop")
        print("PASS: 48 theme/ratio/photo combinations preserve Korean spacing units and paragraph breaks; long unbroken text reduces font size or blocks export")
    finally:
        browser.close()
