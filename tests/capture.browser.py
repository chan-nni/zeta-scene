"""Offline Playwright regression for observed ZETA markup and a mocked panel bridge."""
from pathlib import Path
import os
import base64
import struct

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ROOM = "https://zeta-ai.io/ko/rooms/fixture-a"
ROOM_B = "https://zeta-ai.io/ko/rooms/fixture-b"
FRAME = "https://frame.pingpong.ai/v2/index.html"
PROFILE = "https://zeta-ai.io/ko/plots/fixture/profile"
PANEL = "https://fixture.invalid/src/panel/panel.html"
IMAGE = "https://image.zeta-ai.io/profile-image/fixture.png"
COVER = "https://image.zeta-ai.io/plot-cover-image/fixture.png"
GENERATED = "https://image.zeta-ai.io/profile-image-generation/fixture.png"
GENERATED_THUMB = GENERATED + "?w=64&q=80&f=png"
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02"
    "0000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082"
)
ROOM_HTML = f'''<meta charset="utf-8"><header><button data-testid="chat-header-profile">
  <span class="title16">달빛 우체국</span></button></header>
  <script>document.querySelector('[data-testid="chat-header-profile"]').onclick = () => location.href = '{PROFILE}';</script>
  <div data-scene-ui>SCENE · 가져올 이미지를 클릭하세요</div>
  <iframe title="ad" src="https://fixture.invalid/ad"></iframe>
  <iframe title="scene" src="{FRAME}" width="420" height="420"></iframe>'''
FRAME_HTML = f'''<meta charset="utf-8"><style>
  * {{user-select:none}} body {{font:22px Arial,sans-serif}}
  [role=log] {{height:320px;overflow:auto;position:relative}}
  article {{padding:12px}} img {{width:32px;height:32px}}
  #dialog2 {{max-width: 235px}}
  .tail {{height:390px}}
  </style>
  <div role="log">
    <article data-index="2" data-key="second"><div class="chat">
      <p id="dialog2">두 번째 편지도 도착했어요. 소식이 궁금했어요.</p>
    </div></article>
    <article data-index="1" data-key="first">
      <button id="avatar"><img alt="윤서" src="{IMAGE}?w=64&amp;q=80&amp;f=png"></button>
      <span class="caption1 wrap-break-word">윤서</span>
      <div class="chat"><p id="mix"><em>윤서는 창을 열었다.</em> <span>별이 보이나요?</span></p>
      <p>오래 <strong>기다렸어요.</strong></p></div>
    </article>
    <article data-index="7" data-key="out" class="tail"></article>
    <article data-index="8" data-key="off"><div class="chat"><p>스크롤 후에 보이는 문장</p></div></article>
    <p>SCENE · 안내 문구</p>
  </div>
  <div data-testid="composer-input-box"><textarea>입력 중인 문장</textarea></div>'''
PROFILE_STRIP = PROFILE.replace("fixture/profile", "fixture-strip/profile")
PROFILE_HTML = '''<meta charset="utf-8"><main>
  <div data-sentry-component="PlotBasic"><span class="title1">달빛 우체국</span>
    <div data-sentry-component="PlotCreatorTopRow"><a href="/ko/user/fixture">
      <span>창작자 표시이름</span><span>@fixture_creator</span></a></div>
  </div>
  <div data-sentry-component="PlotCharacterAbout"><div class="heading2">윤서</div>
    <p>달빛 우체국을 운영한다.</p></div>
  <div data-sentry-component="PlotCharacterAbout"><button>
    <img alt="Profile image of 우체국장" width="32" height="32"
         src="https://image.zeta-ai.io/profile-image/fixture.png?w=64">
  </button></div><a href="/ko/search">#판타지</a>
  </main>'''
PROFILE_STRIP_HTML = f'''<meta charset="utf-8"><main>
  <div data-sentry-component="PlotBasic"><span class="title1">썸네일 작품</span>
    <div data-sentry-component="PlotCreatorTopRow"><a href="/ko/user/fixture">
      <img alt="Profile image of 창작자" src="https://image.zeta-ai.io/user-profile-image/fixture.png">
      <span>창작자 표시이름</span><span>@fixture_creator</span>
    </a></div>
  </div>
  <div data-sentry-component="PlotCharacter"><button>
    <img alt="Profile image of 윤서" src="{IMAGE}?w=64" width="32" height="32">
  </button></div>
</main>'''


def paths(page):
    page.route(ROOM, lambda route: route.fulfill(body=ROOM_HTML, content_type="text/html"))
    page.route(FRAME, lambda route: route.fulfill(body=FRAME_HTML, content_type="text/html"))
    page.route(PROFILE, lambda route: route.fulfill(body=PROFILE_HTML, content_type="text/html"))
    page.route(PROFILE_STRIP, lambda route: route.fulfill(body=PROFILE_STRIP_HTML, content_type="text/html"))
    page.route("https://fixture.invalid/ad", lambda route: route.fulfill(body="광고", content_type="text/html"))
    page.route(IMAGE + "**", lambda route: route.fulfill(body=PNG, content_type="image/png",
        headers={"access-control-allow-origin": "*"}))

def load_capture(frame):
    frame.add_script_tag(path=ROOT / "src/zeta/site.js")
    frame.add_script_tag(path=ROOT / "src/zeta/capture.js")

def caret_points(page, frame, selector, offsets):
    coordinates = frame.evaluate("""([selector, offsets]) => {
      const node = document.querySelector(selector).firstChild;
      return offsets.map(i => {
        const range = document.createRange();
        range.setStart(node, i);
        range.collapse(true);
        const r = range.getBoundingClientRect();
        return [r.x, r.y + r.height / 2];
      });
    }""", [selector, offsets])
    iframe = page.locator('iframe[title="scene"]').bounding_box()
    return [(x + iframe["x"] + 2, y + iframe["y"] + 2) for x, y in coordinates]


def adapter_test(browser):
    page = browser.new_page(viewport={"width": 1024, "height": 760})
    page.set_default_timeout(5500)
    paths(page)
    page.goto(ROOM, wait_until="load")
    frame = page.frame(url=FRAME)
    assert frame is not None
    load_capture(page)
    load_capture(frame)
    load_capture(frame)
    top = page.evaluate("__sceneCapture.run('top')")
    assert top == {"title": "달빛 우체국", "canonical": "", "hasScene": True}, top
    assert page.evaluate("__sceneCapture.run('scan')") is None
    assert page.evaluate("room => __sceneCapture.run('open-profile', {room})", ROOM_B) == {"ok": False}
    scan = frame.evaluate("__sceneCapture.run('scan')")
    items = scan["items"]
    assert [item["text"] for item in items] == [
        "윤서는 창을 열었다.", "별이 보이나요?", "오래 기다렸어요.", "두 번째 편지도 도착했어요.", "소식이 궁금했어요."
    ], items
    assert [item["type"] for item in items] == ["narration", "dialogue", "dialogue", "dialogue", "dialogue"]
    assert items[1]["speaker"] == "윤서" and items[1]["image"]["url"].startswith(IMAGE)
    assert len(scan["images"]) == 1 and scan["diagnostics"]["canvases"] == 0
    frame.evaluate("""() => {
      const node = document.querySelector('#dialog2').firstChild;
      const range = document.createRange();
      range.setStart(node, node.textContent.indexOf('소식'));
      range.setEnd(node, node.textContent.length);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }""")
    native = frame.evaluate("__sceneCapture.run('selection').items")
    assert [item["text"] for item in native] == ["소식이 궁금했어요."]
    frame.evaluate("""() => {
      window.messages = []; window.nativeClicks = 0;
      document.querySelector('#mix').addEventListener('click', () => window.nativeClicks++);
      window.chrome = {runtime:{sendMessage: async data => window.messages.push(data)}};
    }""")
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    box = frame.locator("#mix span").bounding_box()
    page.mouse.click(box["x"] + 8, box["y"] + 7)
    frame.wait_for_function("window.messages.length === 1")
    assert frame.evaluate("messages[0].rows[0].text") == "별이 보이나요?"
    assert frame.evaluate("nativeClicks") == 0
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    def drag(start, end):
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end, steps=8)
        frame.locator('[data-scene-highlight="range"]').first.wait_for(state="visible")

    short_points = caret_points(page, frame, "#mix span", [0, 2])
    drag(*short_points)
    mark = frame.locator('[data-scene-highlight="range"]')
    assert mark.count() == 1
    assert abs(mark.bounding_box()["width"] - (short_points[1][0] - short_points[0][0])) < 2
    page.mouse.up()
    frame.wait_for_function("window.messages.length === 2")
    assert frame.evaluate("messages[1].rows[0].text") == "별이"

    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    first, last = caret_points(page, frame, "#dialog2", [2, 17])
    assert first[1] != last[1], "Fixture must wrap to exercise multi-line highlighting"
    drag(last, first)
    assert frame.locator('[data-scene-highlight="range"]').count() >= 2
    page.mouse.up()
    frame.wait_for_function("window.messages.length === 3")
    original = frame.locator("#dialog2").text_content()
    assert frame.evaluate("messages[2].rows[0].text") == original[2:17]

    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    point = caret_points(page, frame, "#dialog2", [3])[0]
    page.mouse.click(*point)
    frame.wait_for_function("window.messages.length === 4")
    assert frame.evaluate("messages[3].rows[0].text") == original
    assert frame.evaluate("messages[2].rows[0].group === messages[3].rows[0].group")
    # Text drags can start in the padding just before the first glyph.
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    first, last = caret_points(page, frame, "#dialog2", [0, 5])
    drag((first[0] - 13, first[1]), last)
    page.mouse.up()
    frame.wait_for_function("window.messages.length === 5")
    assert frame.evaluate("messages[4].method") == "drag"
    assert frame.evaluate("messages[4].rows[0].text") == original[:5]

    # Releasing on the composer keeps the last highlighted text under the pointer.
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    drag(*short_points)
    composer = frame.locator('[data-testid="composer-input-box"] textarea').bounding_box()
    page.mouse.move(composer["x"] + 5, composer["y"] + 5)
    page.mouse.up()
    frame.wait_for_function("window.messages.length === 6")
    assert frame.evaluate("messages[5].rows[0].text") == "별이"
    assert frame.locator('[data-testid="composer-input-box"] textarea').input_value() == "입력 중인 문장"

    # Trackpad/mouse wheel reaches the chat log even though the picker is armed.
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    page.mouse.move(*short_points[0])
    previous_scroll = frame.locator("[role=log]").evaluate("e => e.scrollTop")
    page.mouse.wheel(0, 1000)
    frame.wait_for_function("() => document.querySelector('[role=log]').scrollTop > " + str(previous_scroll))
    expect(frame.locator('[data-scene-picker]')).to_have_count(1)
    assert any(item["text"] == "스크롤 후에 보이는 문장" for item in frame.evaluate("__sceneCapture.run('scan').items"))
    page.keyboard.press("Escape")
    expect(frame.locator('[data-scene-picker]')).to_have_count(0)
    assert frame.evaluate("messages.length") == 6
    page.mouse.wheel(0, -500)
    frame.wait_for_function("document.querySelector('[role=log]').scrollTop < 300")

    frame.goto(FRAME)
    load_capture(frame)
    frame.evaluate("""() => {
      window.messages = [];
      window.chrome = {runtime:{sendMessage:async message=>window.messages.push(message)}};
    }""")
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'image',room,session:'image-esc'}).ok", ROOM)
    page.keyboard.press("Escape")
    expect(frame.locator("[data-scene-picker]")).to_have_count(0)
    assert frame.evaluate("messages.at(-1).session") == "image-esc"
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'image',room,session:'image-click'}).ok", ROOM)
    image_box = frame.locator("#avatar img").bounding_box()
    page.mouse.click(image_box["x"] + 10, image_box["y"] + 10)
    frame.wait_for_function("messages.some(message=>message.kind==='image' && message.session==='image-click')")
    assert frame.evaluate("messages.find(message=>message.kind==='image').image").startswith(IMAGE)

    # Escape in the top-level page is picked up by its temporary watcher.
    page.evaluate("""() => {
      window.topMsgs = [];
      window.chrome = {runtime:{sendMessage: async message => window.topMsgs.push(message)}};
      __sceneCapture.run('watch-escape', {session:'test-top-escape'});
      document.querySelector('[data-testid="chat-header-profile"]').focus();
    }""")
    page.keyboard.press("Escape")
    assert page.evaluate("topMsgs.some(message=>message.type==='scene-picker-cancel' && message.session==='test-top-escape')")
    with page.expect_navigation(url=PROFILE):
        assert page.evaluate("room => __sceneCapture.run('open-profile', {room}).ok", ROOM)
    load_capture(page)
    metadata = page.evaluate("__sceneCapture.run('top')")
    assert metadata["title"] == "달빛 우체국"
    assert metadata["creator"] == "@fixture_creator"
    assert metadata["canonical"] == PROFILE
    assert metadata["character"] == "윤서, 우체국장"
    assert "desc" not in metadata
    assert [image["label"] for image in metadata["images"]] == ["우체국장"]
    assert metadata["tags"] == ["판타지"]
    page.goto(PROFILE_STRIP)
    load_capture(page)
    profile_strip = page.evaluate("__sceneCapture.run('top')")
    assert profile_strip["character"] == "윤서"
    assert profile_strip["images"][0]["label"] == "윤서"
    assert len(profile_strip["images"]) == 1

    linked_room = ROOM_HTML.replace('<button data-testid="chat-header-profile">',
        f'<a data-testid="chat-header-profile" href="{PROFILE}">').replace('</span></button>', '</span></a>')
    page.route(ROOM, lambda route: route.fulfill(body=linked_room, content_type="text/html"))
    page.goto(ROOM)
    load_capture(page)
    linked, unrelated = page.evaluate("""([room, profile, other]) => Promise.all([
      __sceneCapture.run('linked-plot-roster', {room, profile}),
      __sceneCapture.run('linked-plot-roster', {room, profile:other})
    ])""", [ROOM, PROFILE, PROFILE_STRIP])
    assert linked["canonical"] == PROFILE
    assert [image["character"] for image in linked["images"]] == ["우체국장"]
    assert unrelated is None

    page.close()
    print("PASS: cross-origin DOM fixture, chronology, sentence splitting, narration, avatars, native selection, click, drag, Esc, scroll, exact multi-line highlights, reverse drag, paragraph click, drag from padding, release on composer, wheel while picking and Escape, and verified public profile metadata and portraits without biography text")

def alternate_portrait_test(browser):
    page = browser.new_page(viewport={"width": 800, "height": 640})
    paths(page)
    page.route(COVER + "**", lambda route: route.fulfill(body=PNG, content_type="image/png"))
    page.route(GENERATED + "**", lambda route: route.fulfill(body=PNG, content_type="image/png"))
    page.route("https://outside.invalid/**", lambda route: route.abort())
    chat = f"""<style>
      [role=log] {{width:400px; height:400px; overflow:auto}}
      article {{display:flex; align-items:flex-start; gap:10px; padding:4px}}
      p {{margin:4px 0}}
      .portrait {{width:34px;height:34px;flex:none;border-radius:50%}}
      .painted {{background-image:linear-gradient(transparent,transparent),url("{COVER}?w=64")}}
      .other {{background-image:url("https://outside.invalid/profile-image/fake.png")}}
    </style>
    <div role="log">
      <article data-index="0" data-key="css">
        <div class="portrait painted" id="painted" aria-hidden="true"></div>
        <div><span class="caption1 wrap-break-word">서진</span><div class="chat"><p>그 책을 건네줘.</p></div></div>
      </article>
      <article data-index="1" data-key="no-alt">
        <img class="portrait" src="{IMAGE}?w=40">
        <div><span class="caption1 wrap-break-word">윤서</span><div class="chat"><p>여기 있어.</p></div></div>
      </article>
      <article data-index="2" data-key="cover-img">
        <img class="portrait" alt="표지" src="{COVER}?w=90">
        <div><span class="caption1 wrap-break-word">하진</span><div class="chat"><p>같이 읽을까?</p></div></div>
      </article>
      <article data-index="3" data-key="generated">
        <button style="padding:0;border:0;background:none;height:34px"><img class="portrait" id="generated" alt="이안" src="{GENERATED_THUMB.replace('&', '&amp;')}"></button>
        <div><span class="caption1 wrap-break-word">이안</span><div class="chat"><p>책을 한 권 더 가져왔어.</p></div></div>
      </article>
      <article data-index="4" data-key="ignore">
        <div class="portrait other"></div>
        <div><span class="caption1 wrap-break-word">은우</span>
        <div class="chat"><p>이 이미지는 본문에 있어.<img class="portrait" alt="이미지" src="{IMAGE}?w=140"></p></div></div>
      </article>
    </div>"""
    page.route(FRAME, lambda route: route.fulfill(body='<meta charset="utf-8">' + chat, content_type="text/html"))
    page.goto(ROOM)
    frame = page.frame(url=FRAME)
    load_capture(frame)
    result = frame.evaluate("__sceneCapture.run('scan')")
    assert [item["character"] for item in result["images"]] == ["서진", "윤서", "하진", "이안"]
    assert [item["family"] for item in result["images"]] == ["plot-cover-image", "profile-image", "plot-cover-image", "profile-image-generation"]
    row_portraits = {
        row["speaker"]: (row.get("image") or {}).get("character")
        for row in result["items"]
    }
    assert row_portraits == {"서진":"서진", "윤서":"윤서", "하진":"하진", "이안":"이안", "은우":None}, row_portraits
    frame.evaluate("""room => {
      window.messages = [];
      window.chrome = {runtime:{sendMessage:async message=>messages.push(message)}};
      return __sceneCapture.run('pick',{kind:'image',room,session:'css-portrait'});
    }""", ROOM)
    box = frame.locator("#painted").bounding_box()
    page.mouse.click(box["x"] + 12, box["y"] + 12)
    frame.wait_for_function("messages.some(message=>message.type==='scene-pick')")
    assert frame.evaluate("messages.find(message=>message.kind==='image').image") == COVER + "?w=64"
    assert frame.evaluate("room=>__sceneCapture.run('pick',{kind:'image',room,session:'generated-portrait'}).ok", ROOM)
    box = frame.locator("#generated").bounding_box()
    page.mouse.click(box["x"] + 12, box["y"] + 12)
    frame.wait_for_function("messages.some(message=>message.session==='generated-portrait' && message.type==='scene-pick')")
    assert frame.evaluate("messages.find(message=>message.session==='generated-portrait' && message.kind==='image').image") == GENERATED_THUMB
    page.close()
    print("PASS: CSS, cover and generated portraits, missing alt, matching dialogue speakers, click capture and rejection of foreign and inline images")


def grouped_speakers_test(browser):
    page = browser.new_page(viewport={"width": 800, "height": 640})
    paths(page)
    names = ["기록관", "항해사", "정비사", "탐험가", "연구원", "통역사", "경비원"]
    # Two roles can share an image file but remain distinct speakers.
    urls = [f"{IMAGE}?w={60 + i}" for i in [0, 1, 2, 3, 4, 4, 6]]
    members = "".join(f'''
      <div class="speaker">
        <button><img alt="{name}" src="{url}"></button>
        <div><span class="caption1 wrap-break-word">{name}</span>
          <div class="inside"><div class="chat" id="group-line-{i}"><p>{i + 1}번째 보고서가 준비됐어요.</p></div></div>
        </div>
      </div>''' for i, (name, url) in enumerate(zip(names, urls)))
    chat = f"""
    <meta charset="utf-8"><style>
      [role=log] {{width:400px; height:322px; overflow:auto}}
      .speaker {{display:flex; align-items:flex-start; gap:6px; height:48px}}
      .speaker button {{padding:0;border:0;height:32px;background:none}}
      .speaker img {{width:32px;height:32px}}
      p {{margin:0}}
    </style>
    <div role="log">
      <article data-index="1" data-key="one-response"><div>{members}
        <div class="chat"><p><em>모두 창밖을 바라봤다.</em></p></div>
      </div></article>
    </div>"""
    page.route(FRAME, lambda route: route.fulfill(body=chat, content_type="text/html"))
    page.goto(ROOM)
    frame = page.frame(url=FRAME)
    load_capture(frame)
    result = frame.evaluate("__sceneCapture.run('scan')")
    assert [item["character"] for item in result["images"]] == names[:7]
    assert [item["speaker"] for item in result["items"][:7]] == names
    assert [item["image"]["character"] for item in result["items"][:7]] == names
    assert [item["image"]["url"] for item in result["items"][:7]] == urls

    frame.evaluate("""room => {
      window.messages = [];
      window.chrome = {runtime:{sendMessage:async message=>messages.push(message)}};
      return __sceneCapture.run('pick',{kind:'text',room,session:'speaker-in-group'});
    }""", ROOM)
    box = frame.locator("#group-line-3").bounding_box()
    page.mouse.click(box["x"] + 14, box["y"] + 8)
    frame.wait_for_function("messages.some(message=>message.type==='scene-pick')")
    assert frame.evaluate("messages.find(message=>message.kind==='text').rows[0].speaker") == names[3]
    assert frame.evaluate("messages.find(message=>message.kind==='text').rows[0].image.url") == urls[3]

    assert frame.evaluate("room=>__sceneCapture.run('pick',{kind:'image',room,session:'non-first-avatar'}).ok", ROOM)
    box = frame.get_by_role("img", name=names[5]).bounding_box()
    page.mouse.click(box["x"] + 12, box["y"] + 12)
    frame.wait_for_function("messages.some(message=>message.session==='non-first-avatar' && message.type==='scene-pick')")
    assert frame.evaluate("messages.find(message=>message.kind==='image').image") == urls[5]

    frame.locator("[role=log]").evaluate("log => log.style.height='275px'")
    result = frame.evaluate("__sceneCapture.run('scan')")
    assert [item["character"] for item in result["images"]] == names[:6]
    frame.locator("[role=log]").evaluate("log => {log.style.height='360px'; log.scrollTop=0;}")
    result = frame.evaluate("__sceneCapture.run('scan')")
    assert not result["items"][-1]["image"] and result["items"][-1]["speaker"] == ""

    frame.locator("[role=log]").evaluate("log => {log.style.height='115px'; log.scrollTop=0;}")
    watched = frame.evaluate("room=>__sceneCapture.run('watch-portraits',{room,session:'scroll-roster'})", ROOM)
    assert watched["images"] and names[-1] not in [image["character"] for image in watched["images"]]
    frame.locator("[role=log]").evaluate("log => {log.scrollTop=log.scrollHeight;}")
    frame.wait_for_function("""name => messages.some(message => message.type === 'scene-portraits' &&
      message.session === 'scroll-roster' && message.images.some(image => image.character === name))""", arg=names[-1])
    assert frame.evaluate("messages.at(-1).room") == ROOM
    frame.evaluate("__sceneCapture.run('unwatch-portraits',{session:'scroll-roster'})")
    frame.evaluate("""room => {
      const log = document.querySelector('[role=log]');
      log.remove();
      const watch = __sceneCapture.run('watch-portraits',{room,session:'late-chat-log'});
      document.body.append(log);
      return watch;
    }""", ROOM)
    frame.wait_for_function("""() => messages.some(message => message.type === 'scene-portraits' &&
      message.session === 'late-chat-log' && message.images.length)""")
    page.close()
    print("PASS: grouped response exposes each visible avatar, identifies each dialogue speaker, supports click picking, keeps narration unassigned and observes scroll and late chat mount")


def panel_test(browser):
    page = browser.new_page(viewport={"width": 360, "height": 850}, accept_downloads=True)
    page.set_default_timeout(7000)
    paths(page)
    for name in (
        "src/panel/panel.html",
        "src/panel/panel.css",
        "src/panel/panel.js",
        "src/zeta/site.js",
        "src/zeta/connection.js",
        "src/core/engine.js",
        "src/core/selection.js",
    ):
        def fulfill(route, request, file=name):
            mime = "text/html" if file.endswith(".html") else "text/css" if file.endswith(".css") else "text/javascript"
            route.fulfill(body=(ROOT / file).read_bytes(), content_type=mime)
        page.route("https://fixture.invalid/" + name, fulfill)
    page.add_init_script(f"""(() => {{
      const local = {{
        get: async key => ({{[key]: JSON.parse(localStorage.getItem(key))}}),
        set: async entries => {{
          if (window.fixtureFailArchive && 'sceneArchiveV2' in entries) throw Error('archive full');
          Object.entries(entries).forEach(([key,value])=>localStorage.setItem(key,JSON.stringify(value)));
        }},
      }};
      const tab = {{id: 91, windowId: 42, url: {ROOM!r}}};
      window.fixtureTab=tab;
      window.fixtureAllowed = sessionStorage.getItem('scene-frame-permission') === 'yes';
      window.fixtureIssues=[];
      window.fixturePermissionRequests=0;
      window.fixtureAllowRequest=true;
      window.fixtureImages=JSON.parse(sessionStorage.getItem('fixtureStartingImages') || '[]');
      window.fixtureProfileImages=null;
      window.fixtureRoomCanonical='';
      window.fixturePortraitSession=null;
      window.fixturePickCommands=[];
      window.fixtureCanceled=[];
      window.fixturePickSession=null;
      window.fixtureScreenAllowed=false;
      window.fixtureStorageListeners=[];
      window.fixtureSession={{}};
      window.fixtureOpenPanels=[];
      window.fixtureUpdates=[];
      window.fixtureHistory=[];
      window.fixtureActivations=[];
      window.fixtureNavigate=(url, via='history', tabId=tab.id) => {{
        tab.url=url;
        tab.id=tabId;
        if (via==='history') fixtureHistory.forEach(fn=>fn({{tabId:tab.id,frameId:0,url}}));
        else if (via==='update') fixtureUpdates.forEach(fn=>fn(tab.id,{{url}},{{...tab,active:true}}));
        else fixtureActivations.forEach(fn=>fn({{tabId,windowId:tab.windowId}}));
      }};
      window.pickListeners=[];
      window.fixtureDeliver = message => Promise.all(pickListeners.map(listener => listener(
        message, {{url:{FRAME!r},tab:{{id:tab.id}},frameId:2}}
      )));
      window.fixturePick = rows => Promise.all(pickListeners.map(listener => listener(
        {{type:'scene-pick',kind:'text',version:SceneSite.version,room:tab.url,session:fixturePickSession,rows}},
        {{url:{FRAME!r},tab:{{id:tab.id}},frameId:2}}
      )));
      window.fixtureItems = [
        {{id:'n',index:1,text:'윤서는 창을 열었다.',type:'narration',speaker:'윤서'}},
        {{id:'d',group:'d',start:0,end:8,index:2,order:[2,0],text:'별이 보이나요?',type:'dialogue',speaker:'윤서',
          image:{{url:{IMAGE!r}+'?w=64&q=80&f=png'}}}},
      ];
      window.chrome = {{
        permissions: {{
          contains: async () => window.fixtureAllowed,
          request: async args => {{
            fixturePermissionRequests++;
            if (!navigator.userActivation.isActive) fixtureIssues.push('missingPermissionGesture');
            if (args.origins.join() !== 'https://frame.pingpong.ai/*') fixtureIssues.push('badPermissionScope');
            if (!window.fixtureAllowRequest) return false;
            sessionStorage.setItem('scene-frame-permission','yes');
            return window.fixtureAllowed=true;
          }}
        }},
        tabs: {{
          query: async () => [{{...tab}}],
          onUpdated: {{addListener:fn=>fixtureUpdates.push(fn)}},
          onActivated: {{addListener:fn=>fixtureActivations.push(fn)}},
          captureVisibleTab: async windowId => {{
            if (windowId !== tab.windowId) throw Error('wrong window');
            if (!fixtureScreenAllowed) throw Error('Either the activeTab permission or all_urls is required');
            return window.fixtureScreen;
          }},
        }},
        runtime: {{onMessage:{{addListener:fn=>pickListeners.push(fn)}},onInstalled:{{addListener:()=>{{}}}}}},
        sidePanel: {{
          setPanelBehavior: async () => {{}},
          open: async options => fixtureOpenPanels.push(options),
        }},
        contextMenus: {{onClicked:{{addListener:fn=>window.fixtureContextMenuClick=fn}}}},
        storage: {{
          local,
          session: {{
            get: async key => ({{[key]:fixtureSession[key]}}),
            remove: async key => delete fixtureSession[key],
            set: async entries => Object.entries(entries).forEach(([key,value]) => {{
              fixtureSession[key]=value;
              fixtureStorageListeners.forEach(fn=>fn({{[key]:{{newValue:value}}}},'session'));
            }}),
          }},
          onChanged:{{addListener:fn=>fixtureStorageListeners.push(fn)}},
        }},
        webNavigation: {{onHistoryStateUpdated:{{addListener:fn=>fixtureHistory.push(fn)}},getAllFrames: async () => [
          {{frameId:1, parentFrameId:0, documentId:'ad',url:'https://fixture.invalid/ad'}},
          {{frameId:2, parentFrameId:0, documentId:'chat',url:{FRAME!r}}},
        ]}},
        scripting: {{executeScript: async setup => {{
          if (setup.files) return [];
          if (setup.target.allFrames) fixtureIssues.push('allFrames');
          const [cmd, data]=setup.args;
          if (cmd==='pick') {{
            fixturePickCommands.push(data.kind);
            fixturePickSession = data.session;
          }}
          const top=setup.target.frameIds?.[0]===0;
          if (cmd==='cancel') {{fixtureCanceled.push([top, data.session]); return [{{result:{{ok:true}}}}];}}
          if (cmd==='open-profile' && top && data.room === tab.url) {{
            fixtureNavigate({PROFILE!r});
            return [{{result:{{ok:true}}}}];
          }}
          if (cmd==='linked-plot-roster' && top) {{
            return [{{result: data.profile === fixtureRoomCanonical && data.room === tab.url
              ? {{canonical:data.profile, images:fixtureProfileImages || []}} : null}}];
          }}
          if (!top && setup.target.documentIds?.[0]!=='chat') fixtureIssues.push('badFrame');
          if (cmd==='watch-portraits') {{
            fixturePortraitSession=data.session;
            return [{{result:{{ok:true,images:fixtureImages}}}}];
          }}
          if (cmd==='unwatch-portraits') {{
            if (fixturePortraitSession === data.session) fixturePortraitSession=null;
            return [{{result:{{ok:true}}}}];
          }}
          const roomB = tab.url.endsWith('fixture-b');
          return [{{result: top ? (tab.url.includes('/plots/')
            ? {{title:'달빛 우체국',creator:'@fixture_creator',profile:true,canonical:{PROFILE!r},images:fixtureProfileImages ?? fixtureImages}}
            : {{title:roomB?'겨울 도서관':'달빛 우체국',hasScene:true,canonical:fixtureRoomCanonical}})
            : cmd==='pick' ? {{ok:true}} : {{diagnostics:{{log:true,rows:2}},items:roomB?[{{id:'b',index:1,text:'겨울 도서관에 오신 걸 환영해요.',type:'dialogue'}}]:fixtureItems,
              images:fixtureImages}}}}];
        }}}},
      }};
    }})();""")
    page.goto(PANEL)
    expect(page.locator("#quote")).to_have_value("")
    expect(page.locator("#save")).to_be_disabled()
    page.locator('[data-tab="discover"]').click()
    expect(page.locator("#tasteSearchHelp")).to_have_text("제타 검색에서 제목이나 키워드로 새 플롯을 찾아보세요.")
    expect(page.get_by_role("link", name="제타 검색 열기 ↗")).to_have_attribute("href", "https://zeta-ai.io/ko/search")
    page.locator('[data-tab="studio"]').click()
    expect(page.locator(".theme-group-title")).to_have_text(["배경형", "카드형"])
    page.locator('[data-edit="art"]').click()
    expect(page.locator("#art")).not_to_contain_text("스냅샷")
    expect(page.locator("#art")).not_to_contain_text("프롬프트")
    expect(page.locator("#art")).not_to_contain_text("공개 캐릭터 소개")
    expect(page.get_by_label("이미지 파일 추가")).to_be_visible()
    for width in (300, 360, 510):
        page.set_viewport_size({"width": width, "height": 850})
        primary = page.locator("#pickImage").bounding_box()
        candidate = page.locator("#getMetaArt").bounding_box()
        crop = page.locator("#screenArt").bounding_box()
        assert candidate["y"] == crop["y"] and candidate["height"] == crop["height"]
        assert primary["y"] + primary["height"] < candidate["y"]
        assert candidate["x"] == primary["x"] and crop["x"] + crop["width"] <= width
        assert abs(crop["x"] + crop["width"] - primary["x"] - primary["width"]) < 1
        assert page.evaluate("document.documentElement.scrollWidth") == width
        assert page.locator("#screenArt").evaluate("button => getComputedStyle(button).wordBreak") == "keep-all"
    page.set_viewport_size({"width": 360, "height": 850})
    for select in page.locator("select").all():
        style = select.evaluate("""control => {
          const css = getComputedStyle(control);
          return [css.appearance, css.paddingInlineEnd, css.backgroundPosition];
        }""")
        assert style == ["none", "36px", "calc(100% - 19px) 50%, calc(100% - 14px) 50%"], style
    expect(page.locator("#cardCrop")).to_be_hidden()
    expect(page.locator("#dimRow")).to_be_hidden()
    page.locator('[data-edit="design"]').click()
    page.locator('[data-theme="film"]').click()
    page.locator('[data-edit="art"]').click()
    expect(page.locator("#cardCrop")).to_be_visible()
    expect(page.locator("#position")).to_be_disabled()
    assert page.evaluate("restoreDraft({position:20}).backgroundPosition") == 20
    assert page.evaluate("restoreDraft({position:100,backgroundPosition:20}).backgroundPosition") == 20
    page.locator('[data-edit="design"]').click()
    page.locator('[data-theme="rose"]').click()
    page.locator("#getVisible").click()
    modal = page.get_by_role("dialog", name="제타 대화를 연결할까요?")
    expect(modal).to_be_visible()
    expect(page.locator("#visiblePicker")).to_be_hidden()
    assert page.evaluate("fixturePermissionRequests") == 0
    page.locator("#frameAccessLater").click()
    expect(modal).to_be_hidden()
    assert page.evaluate("fixturePermissionRequests") == 0

    page.locator("#pickText").click()
    expect(modal).to_be_visible()
    page.evaluate("fixtureAllowRequest = false")
    page.locator("#frameAccessContinue").click()
    expect(page.locator("#frameAccessStatus")).to_contain_text("Chrome에서 허용해야")
    expect(modal).to_be_visible()
    assert page.evaluate("fixturePickCommands") == []
    page.evaluate("fixtureAllowRequest = true")
    page.locator("#frameAccessContinue").click()
    expect(modal).to_be_hidden()
    expect(page.locator("#toast")).to_contain_text("드래그는 강조한 글자를")
    assert page.evaluate("fixturePickCommands") == ["text"]

    # Reset the simulated origin grant to verify automatic resume for the list independently.
    page.evaluate("fixtureAllowed = false")
    page.locator("#getVisible").click()
    expect(modal).to_be_visible()
    expect(page.locator("#visiblePicker")).to_be_hidden()
    page.locator("#frameAccessContinue").click()
    expect(modal).to_be_hidden()
    expect(page.locator("#visibleItems input")).to_have_count(2)
    assert page.evaluate("fixturePermissionRequests") == 3
    page.locator("#visibleItems input").nth(0).check()
    page.locator("#visibleItems input").nth(1).check()
    page.get_by_role("button", name="위로", exact=True).last.click()
    page.locator("#addVisible").click()
    expect(page.locator("#quote")).to_have_value("별이 보이나요?\n윤서는 창을 열었다.")
    expect(page.locator("#plot")).to_have_value("달빛 우체국")
    expect(page.locator("#character")).to_have_value("윤서")
    expect(page.locator("#imageOrigin")).to_have_text("제타 캐릭터 이미지")
    page.wait_for_function("JSON.parse(localStorage.getItem('sceneDraftV2')).imageOrigin==='original'")
    assert page.evaluate("fixtureIssues") == []
    with page.expect_download() as result:
        page.locator("#export").click()
    data = result.value.path().read_bytes()
    assert data.startswith(b"\x89PNG") and struct.unpack(">II", data[16:24]) == (1080, 1350)
    page.locator("#save").click()
    expect(page.locator("#count")).to_have_text("1")
    original_card = page.evaluate("JSON.parse(localStorage.getItem('sceneArchiveV2'))[0]")
    page.locator('[data-edit="info"]').click()
    page.locator('#cardTitle').fill('우리의 첫 배달')
    page.locator("#getMeta").click()
    expect(page.locator("#openPlotProfile")).to_be_visible()
    expect(page.locator("#creator")).to_have_value("")
    page.locator("#openPlotProfile").click()
    expect(page.locator("#creator")).to_have_value("@fixture_creator")
    expect(page.locator("#url")).to_have_value(PROFILE)
    expect(page.locator("#roomExit")).to_be_hidden()
    expect(page.locator("#studioEditor")).to_be_visible()
    page.locator("#privateName").fill("윤서")
    expect(page.locator("#publicOK")).not_to_be_checked()
    page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value:{writeText: async value=>window.fixtureClipboard=value}
    })""")
    page.locator("#copyLink").click()
    page.wait_for_function("typeof fixtureClipboard === 'string'")
    assert page.evaluate("fixtureClipboard") == PROFILE
    page.locator("#url").fill(ROOM)
    expect(page.locator("#copyLink")).to_be_disabled()
    page.locator("#url").fill(PROFILE)
    assert page.evaluate("shareText()").splitlines() == [
        "달빛 우체국 | @fixture_creator", "같은 세계관, 나만의 새로운 이야기.", PROFILE,
    ]
    assert page.locator("#tags").count() == 0
    expect(page.locator("#privateName")).to_be_visible()
    page.locator("#save").click()
    expect(page.locator("#saveChoice")).to_be_visible()
    page.locator("#saveCancel").click()
    expect(page.locator("#count")).to_have_text("1")
    page.locator("#save").click()
    page.locator("#saveAsNew").click()
    expect(page.locator("#count")).to_have_text("2")
    page.locator('#cardTitle').fill('다시 쓴 첫 배달')
    page.locator("#save").click()
    page.locator("#saveReplace").click()
    expect(page.locator("#count")).to_have_text("2")
    updated = page.evaluate("JSON.parse(localStorage.getItem('sceneArchiveV2'))")
    previous = next(card for card in updated if card["id"] == original_card["id"])
    assert previous["created"] == original_card["created"] and previous["cardTitle"] == original_card["cardTitle"]
    assert updated[0]["id"] != original_card["id"] and updated[0]["cardTitle"] == "다시 쓴 첫 배달"
    page.locator('[data-tab="archive"]').click()
    expect(page.locator("#cards strong")).to_have_text(["다시 쓴 첫 배달", "달빛 우체국"])
    page.reload()
    page.locator('[data-tab="archive"]').click()
    expect(page.locator("#cards strong")).to_have_text(["다시 쓴 첫 배달", "달빛 우체국"])
    page.get_by_role("button", name="다시 보기").first.click()
    expect(page.locator("#quote")).to_have_value("별이 보이나요?\n윤서는 창을 열었다.")
    page.evaluate("fixtureNavigate", ROOM)
    page.locator("#getVisible").click()
    page.locator("#visibleItems input").first.check()
    page.evaluate("fixtureNavigate", ROOM_B)
    expect(page.locator("#visiblePicker")).to_be_hidden()
    expect(page.locator("#roomExit")).to_be_hidden()
    expect(page.locator("#quote")).to_have_value("")
    expect(page.locator("#currentRoomTitle")).to_have_text("겨울 도서관")
    page.locator("#getVisible").click()
    expect(page.locator("#visibleItems input")).to_have_count(1)
    expect(page.locator("#addVisible")).to_be_disabled()
    page.locator("#visibleItems input").check()
    page.locator("#addVisible").click()
    expect(page.locator("#quote")).to_have_value("겨울 도서관에 오신 걸 환영해요.")
    expect(page.locator("#plot")).to_have_value("겨울 도서관")
    page.locator('[data-tab="archive"]').click()
    page.once("dialog", lambda d: d.accept())
    page.get_by_role("button", name="삭제", exact=True).first.click()
    expect(page.locator("#count")).to_have_text("1")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator('[data-tab="studio"]').click()
    page.locator('#clear').click()
    page.evaluate("fixtureNavigate", ROOM)
    assert page.locator('#getSelection,#screenText,#titleCapture').count() == 0
    expect(page.locator('#diagBox')).to_be_hidden()
    page.locator('#diagnose').click()
    expect(page.locator('#diagText')).to_contain_text('"state": "ready"')
    expect(page.locator('#diagnose')).to_have_attribute("aria-expanded", "true")
    page.locator('#diagnose').click()
    expect(page.locator('#diagBox')).to_be_hidden()
    expect(page.locator('#diagnose')).to_have_attribute("aria-expanded", "false")
    page.locator('#diagnose').click()
    expect(page.locator('#diagText')).to_contain_text('"rows": 2')
    page.locator('#diagnose').click()

    page.locator("#pickText").click()
    expect(page.locator("#pickText")).to_have_text("선택 모드 끄기")
    page.keyboard.press("Escape")
    expect(page.locator("#pickText")).to_have_text("직접 클릭 / 드래그")
    page.wait_for_function("fixtureCanceled.filter(item=>item[1]===fixturePickSession).length===2")
    page.locator("#pickText").click()
    expect(page.locator("#pickText")).to_have_text("선택 모드 끄기")
    page.locator("#pickText").click()
    expect(page.locator("#pickText")).to_have_text("직접 클릭 / 드래그")

    partial = {"id": "d-part", "group": "d", "start": 3, "end": 5, "index": 2,
               "order": [2, 3], "text": "보이", "type": "dialogue"}
    later = {"id": "last", "index": 3, "order": [3], "text": "편지를 건넸다.", "type": "narration"}
    page.locator('#pickText').click()
    expect(page.locator('#toast')).to_contain_text('드래그는 강조한 글자를')
    page.evaluate("row => fixturePick([row])", later)
    expect(page.locator('#quote')).to_have_value("편지를 건넸다.")
    page.locator('#pickText').click()
    page.evaluate("row => fixturePick([row])", partial)
    expect(page.locator('#quote')).to_have_value("보이\n편지를 건넸다.")
    page.evaluate("row => fixturePick([row])", partial)
    expect(page.locator('#quote')).to_have_value("보이\n편지를 건넸다.")
    expect(page.locator('#toast')).to_have_text("이미 추가한 범위예요.")

    page.locator('#getVisible').click()
    page.evaluate("""() => {
      fixtureItems[0].text = '좁은 패널에서도 문장과 버튼이 겹치지 않는지 확인하는 긴 지문입니다. '.repeat(4).trim();
    }""")
    page.locator('#visibleItems input').nth(1).check()
    page.locator('#visibleItems input').nth(0).check()
    expect(page.locator('#captureSelected li')).to_have_count(2)
    for width in (300, 510):
        page.set_viewport_size({"width": width, "height": 850})
        boxes = page.locator('#captureSelected li').evaluate_all("""rows => rows.map(row => {
          const text = row.querySelector('.capture-selected-text').getBoundingClientRect();
          const buttons = row.querySelector('.capture-selected-actions').getBoundingClientRect();
          return [text.bottom, buttons.top, buttons.left];
        })""")
        assert all(bottom <= top for bottom, top, _ in boxes) and boxes[0][2] == boxes[1][2]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    first = page.locator('#captureSelected .capture-selected-text').first.text_content()
    assert first.startswith('윤서 · 좁은 패널')
    page.locator('#addVisible').click()
    expected = first.removeprefix('윤서 · ') + "\n별이 보이나요?\n편지를 건넸다."
    expect(page.locator('#quote')).to_have_value(expected)
    page.wait_for_function("JSON.parse(localStorage.getItem('sceneDraftV2'))?.captureRows?.length===3")
    page.reload()
    expect(page.locator('#quote')).to_have_value(expected)
    page.locator('#quote').fill("직접 수정한 문장")
    page.evaluate("row => fixturePick([row])", partial)
    expect(page.locator('#quote')).to_have_value("직접 수정한 문장\n보이")
    # Connect the panel flow to the actual capture script in the test chat frame.
    chat = browser.new_page(viewport={"width": 1024, "height": 760})
    paths(chat)
    chat.goto(ROOM)
    frame = chat.frame(url=FRAME)
    assert frame is not None
    load_capture(frame)
    frame.evaluate("""() => {
      window.messages = [];
      window.chrome = {runtime:{sendMessage: async message => window.messages.push(message)}};
    }""")
    rows = frame.evaluate("__sceneCapture.run('scan').items")
    delayed_images = []
    page.route(IMAGE + "**", lambda route: delayed_images.append(route))
    page.locator('#clear').click()
    page.evaluate("rows => fixtureItems = rows", rows)
    page.locator('#getVisible').click()
    expect(page.locator("#visibleItems input")).to_have_count(len(rows))
    for i in (0, 1, 2, 3):
        page.locator("#visibleItems input").nth(i).check()
    page.locator('#addVisible').click()
    initial_quote = "\n".join(row["text"] for row in rows[:4])
    expect(page.locator('#quote')).to_have_value(initial_quote)
    expect(page.locator('#visiblePicker')).to_be_hidden()
    expect(page.locator('#toast')).to_have_text('명장면을 추가했어요.')
    page.locator('#pickText').click()
    expect(page.locator('#toast')).to_contain_text('드래그는 강조한 글자를')
    text = frame.locator("#dialog2").text_content()
    start_at = text.index("소식")
    first, last = caret_points(chat, frame, '#dialog2', [start_at, start_at + 4])
    assert frame.evaluate("room => __sceneCapture.run('pick',{kind:'text',room}).ok", ROOM)
    chat.mouse.move(*first)
    chat.mouse.down()
    chat.mouse.move(*last, steps=8)
    frame.locator('[data-scene-highlight="range"]').first.wait_for(state="visible")
    chat.mouse.up()
    frame.wait_for_function('messages.length === 1')
    message = frame.evaluate('messages[0]')
    assert message["rows"][0]["text"] == text[start_at:start_at + 4]
    assert message["method"] == "drag"
    page.evaluate("message => fixtureDeliver(message)", message)
    expect(page.locator('#quote')).to_have_value(initial_quote + "\n" + text[start_at:start_at + 4])
    expect(page.locator('#toast')).to_contain_text('드래그한 글자를 추가했어요.')
    assert page.locator('#quote').evaluate("textarea => textarea.scrollTop > 0")
    assert len(delayed_images) == 1
    delayed_images[0].fulfill(body=PNG, content_type="image/png",
        headers={"access-control-allow-origin": "*"})
    expect(page.locator('#imageOrigin')).to_have_text('제타 캐릭터 이미지')
    page.evaluate("message => fixtureDeliver(message)", message)
    expect(page.locator('#toast')).to_have_text("이미 추가한 범위예요.")
    expect(page.locator('#quote')).to_have_value(initial_quote + "\n" + text[start_at:start_at + 4])
    # A standalone opening narration has no speaker or row-level picture.
    # Reproduce the reported flow using the known portrait from a visible nearby row.
    intro = {"id": "intro", "index": 0, "order": [0], "type": "narration",
             "text": "늦은 저녁, 달빛 우체국에 불이 켜졌다."}
    earlier_scan = frame.evaluate("__sceneCapture.run('scan')")
    nearby_images = earlier_scan["images"]
    assert len(nearby_images) == 1
    page.unroute(IMAGE + "**")
    paths(page)
    page.route(IMAGE, lambda route: route.fulfill(status=403, body="published thumbnail only",
        headers={"access-control-allow-origin":"*"}))
    page.locator('#clear').click()
    page.evaluate("([row, images])=>{fixtureItems=[row];fixtureImages=images;}", [intro, nearby_images])
    page.locator('#getVisible').click()
    expect(page.locator('#visibleItems input')).to_have_count(1)
    page.locator('#visibleItems input').check()
    page.locator('#addVisible').click()
    expect(page.locator('#quote')).to_have_value(intro["text"])
    expect(page.locator('#imageOrigin')).to_have_text("제타 캐릭터 썸네일")
    expect(page.locator('#character')).to_have_value("")

    # Removing an image intentionally must not bring it back on another selection.
    page.locator('[data-edit="art"]').click()
    page.locator('#removeArt').click()
    page.evaluate("row=>fixturePick([row])", intro)
    expect(page.locator('#toast')).to_have_text("이미 추가한 범위예요.")
    expect(page.locator('#imageOrigin')).to_have_text("")

    # The avatar can still be on screen while its own text is missing from the DOM.
    overview = f"""<meta charset="utf-8"><style>
      [role=log] {{height:230px;overflow:auto}}
      article {{margin: 12px}} .tail {{height:400px}}
      img {{width:32px;height:32px}}
    </style><div role="log">
      <article data-index="0" data-key="intro"><div class="chat"><p><em>{intro['text']}</em></p></div></article>
      <article data-index="1" data-key="avatar"><span class="caption1 wrap-break-word">윤서</span>
        <img alt="윤서" src="{IMAGE}?w=64"></article>
      <div class="tail"></div>
      <article data-index="2" data-key="offscreen"><img alt="화면 밖 인물" src="{IMAGE}?w=80"></article>
    </div>"""
    chat.route(FRAME, lambda route: route.fulfill(body=overview, content_type="text/html"))
    chat.reload()
    frame = chat.frame(url=FRAME)
    load_capture(frame)
    scan = frame.evaluate("__sceneCapture.run('scan')")
    assert len(scan["items"]) == 1 and not scan["items"][0].get("image")
    assert [portrait["character"] for portrait in scan["images"]] == ["윤서"]

    # Multiple visible people must not be silently assigned to narrator-only text.
    second_url = IMAGE.replace("fixture.png", "second.png")
    cast = [*scan["images"], {"url":second_url + "?w=64", "character":"우체국장", "label":"우체국장"}]
    page.locator('#clear').click()
    page.evaluate("images=>fixtureImages=images",cast)
    page.evaluate("row=>fixturePick([row])",scan["items"][0])
    expect(page.locator('#quote')).to_have_value(intro["text"])
    expect(page.locator('#imageOrigin')).to_have_text("")

    # A named speaker can use their own visible avatar in a multi-character room.
    named = {"id":"no-avatar-in-message", "index":3, "order":[3], "type":"dialogue",
             "speaker":"윤서", "text":"창가에 앉을래요?"}
    page.route(COVER + "**", lambda route: route.fulfill(body=PNG, content_type="image/png",
        headers={"access-control-allow-origin":"*"}))
    cover_cast = [{"url": COVER + "?w=64", "character": "윤서", "label": "윤서"}, cast[1]]
    page.evaluate("images=>fixtureImages=images", cover_cast)
    narrator = {"id":"observer", "index":2, "order":[2], "type":"narration",
                "speaker":"관찰자", "text":"문 밖에서 지켜보았다."}
    page.evaluate("rows=>fixturePick(rows)", [narrator, named])
    expect(page.locator('#imageOrigin')).to_have_text("제타 캐릭터 이미지")

    # When only the sized generated portrait is available, both import routes use it.
    page.route(GENERATED, lambda route: route.fulfill(status=404,
        headers={"access-control-allow-origin":"*"}))
    page.route(GENERATED_THUMB, lambda route: route.fulfill(body=PNG, content_type="image/png",
        headers={"access-control-allow-origin":"*"}))
    page.locator('#clear').click()
    page.evaluate("url=>fixtureImages=[{url,label:'윤서',character:'윤서'}]", GENERATED_THUMB)
    page.evaluate("row=>fixturePick([row])", named)
    expect(page.locator('#imageOrigin')).to_have_text("제타 캐릭터 썸네일")
    page.locator('[data-edit="art"]').click()
    page.locator('#removeArt').click()
    page.locator('#getMetaArt').click()
    page.locator("#imageCandidates button").filter(has=page.locator(f'img[src="{GENERATED_THUMB}"]')).click()
    expect(page.locator('#imageOrigin')).to_have_text("제타 캐릭터 썸네일")

    # A direct selection delivers the very same narrator-only message through the panel.
    page.locator('#clear').click()
    page.evaluate("images=>fixtureImages=images",scan["images"])
    page.locator('#pickText').click()
    expect(page.locator('#pickText')).to_have_text("선택 모드 끄기")
    session = page.evaluate("fixturePickSession")
    frame.evaluate("""([room, session])=>{
      window.messages=[];
      window.chrome={runtime:{sendMessage:async message=>window.messages.push(message)}};
      return __sceneCapture.run('pick',{kind:'text',room,session}).ok;
    }""", [ROOM,session])
    box = frame.locator('.chat em').bounding_box()
    chat.mouse.click(box['x'] + 10, box['y'] + box['height']/2)
    frame.wait_for_function("messages.some(value=>value.type==='scene-pick')")
    message = frame.evaluate("messages.find(value=>value.type==='scene-pick')")
    page.evaluate("message=>fixtureDeliver(message)",message)
    expect(page.locator('#quote')).to_have_value(intro["text"])
    expect(page.locator('#imageOrigin')).to_have_text("제타 캐릭터 썸네일")

    # Preview, PNG, and archive all use the chosen photo visibility.
    page.wait_for_function("JSON.parse(localStorage.getItem('sceneDraftV2'))?.imageData")
    photo_data = page.evaluate("JSON.parse(localStorage.getItem('sceneDraftV2')).imageData")
    page.locator('[data-edit="design"]').click()
    page.locator('[data-theme="film"]').click()
    page.locator('[data-edit="art"]').click()
    expect(page.locator("#positionHint")).to_have_text("위쪽 ↔ 아래쪽")
    expect(page.locator("#position")).to_be_enabled()
    expect(page.locator("#dimRow")).to_be_hidden()
    page.locator("#position").press("End")
    expect(page.locator("#position")).to_have_value("100")
    page.locator('[data-edit="design"]').click()
    page.locator('[data-ratio="16:9"]').click()
    page.locator('[data-edit="art"]').click()
    expect(page.locator("#positionHint")).to_have_text("왼쪽 ↔ 오른쪽")
    page.locator('#previewBackground').click()
    expect(page.locator("#artTab")).to_be_hidden()
    expect(page.locator("#art")).to_be_hidden()
    expect(page.locator("#design")).to_be_visible()
    page.locator('#previewPortrait').click()
    expect(page.locator("#artTab")).to_be_visible()
    page.locator("#artTab").click()
    expect(page.locator("#position")).to_have_value("100")
    expect(page.locator("#position")).to_be_enabled()
    page.locator('[data-edit="design"]').click()
    page.locator('[data-ratio="4:5"]').click()
    page.locator('[data-theme="rose"]').click()
    page.locator('[data-edit="art"]').click()
    expect(page.locator("#cardCrop")).to_be_hidden()
    expect(page.locator("#dim")).to_be_enabled()
    before_dim = page.locator("#canvas").evaluate("canvas=>canvas.toDataURL()")
    page.locator("#dim").press("End")
    assert page.locator("#canvas").evaluate("canvas=>canvas.toDataURL()") != before_dim
    expect(page.locator('#previewPortrait')).to_have_attribute("aria-pressed", "true")
    with_portrait = page.locator('#canvas').evaluate("canvas=>canvas.toDataURL('image/png')")
    page.locator('#previewBackground').click()
    expect(page.locator('#previewBackground')).to_have_attribute("aria-pressed", "true")
    background = page.locator('#canvas').evaluate("canvas=>canvas.toDataURL('image/png')")
    assert with_portrait != background
    assert page.evaluate("displayedImage() === null")
    with page.expect_download() as export:
        page.locator('#export').click()
    assert export.value.path().read_bytes() == base64.b64decode(background.split(',', 1)[1])
    page.locator('#previewPortrait').click()
    expect(page.locator('#previewPortrait')).to_have_attribute("aria-pressed", "true")
    assert page.locator('#canvas').evaluate("canvas=>canvas.toDataURL('image/png')") == with_portrait
    page.locator('#previewBackground').click()
    page.locator('#save').click()
    expect(page.locator('#count')).to_have_text('2')
    saved = page.evaluate("JSON.parse(localStorage.getItem('sceneArchiveV2'))[0]")
    assert saved["photoMode"] == "background" and saved["imageData"] == photo_data
    assert "description" not in saved and "artMode" not in saved
    page.evaluate("""() => {
      const cards = JSON.parse(localStorage.getItem('sceneArchiveV2'));
      Object.assign(cards[0], {description: '구버전 공개 소개', artMode: 'mood'});
      localStorage.setItem('sceneArchiveV2', JSON.stringify(cards));
    }""")
    page.reload()
    page.locator('[data-tab="archive"]').click()
    page.get_by_role("button", name="다시 보기").first.click()
    expect(page.locator('#previewBackground')).to_have_attribute("aria-pressed", "true")
    expect(page.locator('#quote')).to_have_value(intro["text"])
    page.locator('#previewPortrait').click()
    assert page.locator('#canvas').evaluate("canvas=>canvas.toDataURL('image/png')") == with_portrait
    page.locator('[data-tab="archive"]').click()
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="삭제", exact=True).first.click()
    expect(page.locator('#count')).to_have_text('1')
    page.locator('[data-tab="studio"]').click()

    page.locator('#clear').click()
    page.locator('#quote').fill('혹시 감기 걸릴까 걱정했어. 따뜻하게 입어.')
    page.locator('#save').click()
    expect(page.locator('#count')).to_have_text('2')
    page.locator('[data-tab="discover"]').click()
    expect(page.locator('#taste')).to_contain_text("다정 · 저장한 카드 1개")
    expect(page.locator('#taste')).to_contain_text("걱정")
    expect(page.locator("#tasteSearchHelp")).to_have_text("아래 검색어를 누르면 제타에서 해당 태그의 검색 결과가 열려요.")
    search = page.get_by_role("link", name="#다정 검색 ↗")
    assert search.get_attribute("href") == "https://zeta-ai.io/ko/search?keyword=%23%EB%8B%A4%EC%A0%95"
    assert page.locator("#getCatalog").count() == 0

    # All paths that apply a real image still work from the shortened image tab.
    page.locator('[data-tab="studio"]').click()
    page.locator('#previewPortrait').click()
    page.locator('[data-edit="art"]').click()
    page.unroute(IMAGE)
    page.locator("#pickImage").click()
    expect(page.locator("#pickImage")).to_have_text("선택 모드 끄기")
    assert page.locator("#pickImage").evaluate("""button => {
      const style = getComputedStyle(button);
      return style.color === 'rgb(255, 246, 251)' &&
        style.backgroundColor === 'rgb(56, 40, 61)';
    }""")
    page.keyboard.press("Escape")
    expect(page.locator("#pickImage")).to_have_text("제타 이미지 클릭해서 가져오기")
    page.locator("#pickImage").click()
    expect(page.locator("#pickImage")).to_have_text("선택 모드 끄기")
    page.locator("#pickImage").click()
    expect(page.locator("#pickImage")).to_have_attribute("aria-pressed", "false")
    page.locator("#pickImage").click()
    expect(page.locator("#pickImage")).to_have_text("선택 모드 끄기")
    page.evaluate("""url => fixtureDeliver({
      type:'scene-pick', kind:'image', version:SceneSite.version,
      room:fixtureTab.url, session:fixturePickSession, image:url,
    })""", IMAGE)
    expect(page.locator("#imageOrigin")).to_have_text("제타 캐릭터 이미지")
    page.locator("#removeArt").click()

    page.evaluate("""([profile, portrait]) => {
      fixtureTab.url = profile;
      fixtureImages = [{url:portrait,label:'윤서'}];
    }""", [PROFILE, IMAGE])
    page.locator("#getMetaArt").click()
    page.get_by_role("button", name="윤서", exact=True).click()
    expect(page.locator("#imageOrigin")).to_have_text("제타 캐릭터 이미지")
    page.get_by_label("이미지 파일 추가").set_input_files({
        "name": "scene-fixture.png", "mimeType": "image/png", "buffer": PNG,
    })
    expect(page.locator("#imageOrigin")).to_contain_text("불러온 이미지")

    page.evaluate("""() => {
      const shot = document.createElement('canvas');
      shot.width = 240;
      shot.height = 160;
      const paint = shot.getContext('2d');
      paint.fillStyle = '#3a5a91';
      paint.fillRect(0, 0, 240, 160);
      fixtureScreen = shot.toDataURL('image/png');
    }""")
    page.locator("#screenArt").click()
    expect(page.locator("#screenAccess")).to_be_visible()
    expect(page.locator("#screenAccess")).to_contain_text("SCENE으로 화면 영역 선택")
    # Run the actual service worker menu handler with mocked extension APIs.
    page.evaluate("window.importScripts = () => {}")
    page.add_script_tag(path=ROOT / "src/background/background.js")
    page.evaluate("""() => fixtureContextMenuClick({menuItemId:'scene-screen-crop'},
      {id:91,url:'https://example.test/'})""")
    assert not page.evaluate("fixtureOpenPanels.length")
    page.evaluate("""() => {
      fixtureScreenAllowed=true;
      fixtureContextMenuClick({menuItemId:'scene-screen-crop'},fixtureTab);
    }""")
    expect(page.locator("#screenAccess")).to_be_hidden()
    expect(page.locator("#screenPicker")).to_be_visible()
    assert page.evaluate("fixtureOpenPanels") == [{"tabId": 91}]
    assert not page.evaluate("fixtureSession.sceneContextCrop")
    canvas = page.locator("#screenCanvas")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    x, y = box["x"], box["y"]
    page.mouse.move(x + box["width"] * 0.2, y + box["height"] * 0.2)
    page.mouse.down()
    page.mouse.move(x + box["width"] * 0.7, y + box["height"] * 0.7)
    page.mouse.up()
    page.locator("#screenApply").click()
    expect(page.locator("#imageOrigin")).to_contain_text("화면 캡처 이미지")
    expect(page.locator("#screenPicker")).to_be_hidden()
    page.locator("#screenArt").click()
    expect(page.locator("#screenPicker")).to_be_visible()
    page.locator("#previewBackground").click()
    expect(page.locator("#screenPicker")).to_be_hidden()
    expect(page.locator("#artTab")).to_be_hidden()
    assert page.evaluate("shot === null")

    # Moving rooms is handled on navigation, before a new selection can be armed.
    home = "https://zeta-ai.io/ko"
    page.evaluate("fixtureNavigate", ROOM)
    page.locator("#quote").fill("저장하지 않은 기존 대화방 장면")
    page.locator("#getVisible").click()
    expect(page.locator("#visiblePicker")).to_be_visible()
    page.evaluate("fixtureNavigate('https://example.test/', 'activate', 92)")
    expect(page.locator("#roomWelcome")).to_be_visible()
    expect(page.locator("#roomExit")).to_be_hidden()
    page.evaluate("url => fixtureNavigate(url, 'activate', 91)", ROOM)
    expect(page.locator("#quote")).to_have_value("저장하지 않은 기존 대화방 장면")
    page.evaluate("url => fixtureNavigate(url, 'update')", home)
    expect(page.locator("#roomExit")).to_be_visible()
    expect(page.locator("#visiblePicker")).to_be_hidden()
    expect(page.locator("#getVisible")).to_be_disabled()
    page.keyboard.press("Escape")
    expect(page.locator("#roomExit")).to_be_hidden()
    expect(page.locator("#resolveRoomDraft")).to_be_visible()
    expect(page.locator("#studioEditor")).to_be_hidden()
    page.evaluate("fixtureNavigate", ROOM_B)
    expect(page.locator("#roomExit")).to_be_hidden()
    expect(page.locator("#getVisible")).to_be_disabled()
    page.locator("#resolveRoomDraft").click()
    count = int(page.locator("#count").text_content())
    page.evaluate("fixtureFailArchive=true")
    page.locator("#roomExitSave").click()
    expect(page.locator("#roomExitStatus")).to_contain_text("초안을 그대로 두었어요")
    expect(page.locator("#quote")).to_have_value("저장하지 않은 기존 대화방 장면")
    expect(page.locator("#count")).to_have_text(str(count))
    page.evaluate("fixtureFailArchive=false")
    page.locator("#roomExitSave").click()
    expect(page.locator("#roomExit")).to_be_hidden()
    expect(page.locator("#quote")).to_have_value("")
    expect(page.locator("#count")).to_have_text(str(count + 1))
    expect(page.locator("#currentRoomTitle")).to_have_text("겨울 도서관")
    assert page.evaluate("JSON.parse(localStorage.getItem('sceneArchiveV2'))[0].source") == ROOM
    page.locator("#getVisible").click()
    page.locator("#visibleItems input").check()
    page.locator("#addVisible").click()
    expect(page.locator("#quote")).to_have_value("겨울 도서관에 오신 걸 환영해요.")
    page.evaluate("fixtureNavigate", home)
    expect(page.locator("#roomExit")).to_be_visible()
    page.evaluate("fixtureNavigate", ROOM_B)
    expect(page.locator("#roomExit")).to_be_hidden()
    expect(page.locator("#quote")).to_have_value("겨울 도서관에 오신 걸 환영해요.")
    page.evaluate("fixtureNavigate", home)
    page.locator("#roomExitDiscard").click()
    expect(page.locator("#roomWelcome")).to_be_visible()
    expect(page.locator("#quote")).to_have_value("")
    expect(page.locator("#count")).to_have_text(str(count + 1))

    # A draft made before the avatar was discovered is filled without reselecting text.
    page.evaluate("fixtureNavigate", ROOM)
    page.evaluate("fixtureImages=[]")
    late_row = {"id": "late-photo", "index": 1, "text": "관찰자 시점으로 기록한 장면.", "type": "narration", "speaker": "관찰자"}
    page.evaluate("row=>fixturePick([row])", late_row)
    expect(page.locator("#quote")).to_have_value(late_row["text"])
    expect(page.locator("#previewPhotoHint")).to_contain_text("가져온 사진이 없어요")
    late_url = GENERATED.replace("fixture.png", "late.png")
    late_requests = []
    def delay_image_fetch(route):
        if route.request.resource_type == "fetch":
            late_requests.append(route)
        else:
            route.fulfill(body=PNG, content_type="image/png")
    page.route(late_url, delay_image_fetch)
    late_faces = [{"url": late_url, "label": "윤서", "character": "윤서"}]
    page.evaluate("faces=>fixtureImages=faces", [*late_faces, {"url": IMAGE, "label":"서진", "character":"서진"}])
    page.locator('[data-edit="art"]').click()
    page.locator("#getMetaArt").click()
    expect(page.locator(f'#imageCandidates img[src="{late_url}"]')).to_have_count(1)
    expect(page.locator("#imageCandidates").get_by_role("button", name="서진", exact=True)).to_have_count(1)
    expect(page.locator("#previewPhotoHint")).to_contain_text("가져온 사진이 없어요")
    page.evaluate("faces=>fixtureImages=faces", late_faces)
    with page.expect_request(lambda req: req.url == late_url and req.resource_type == "fetch"):
        page.locator("#getMetaArt").click()
    expect(page.locator("#previewPhotoHint")).to_have_text("제타 캐릭터 사진을 불러오는 중이에요.")
    assert len(late_requests) == 1
    late_requests[0].fulfill(body=PNG, content_type="image/png", headers={"access-control-allow-origin": "*"})
    expect(page.locator("#imageOrigin")).to_have_text("제타 캐릭터 이미지")
    expect(page.locator("#quote")).to_have_value(late_row["text"])
    page.unroute(late_url)
    page.route(late_url, lambda route: route.fulfill(body=PNG, content_type="image/png",
        headers={"access-control-allow-origin": "*"}))

    # Respect an explicit photo removal across reloads, while filling an old draft with no photo.
    page.locator("#removeArt").click()
    page.wait_for_function("JSON.parse(localStorage.getItem('sceneDraftV2')).photoAutoDisabled")
    page.evaluate("""faces=>sessionStorage.setItem('fixtureStartingImages', JSON.stringify(faces))""", late_faces)
    page.reload()
    expect(page.locator("#quote")).to_have_value(late_row["text"])
    expect(page.locator("#imageOrigin")).to_have_text("")
    page.locator('[data-edit="art"]').click()
    page.locator("#getMetaArt").click()
    expect(page.locator("#imageCandidates button")).to_have_count(1)
    expect(page.locator("#imageOrigin")).to_have_text("")
    page.evaluate("""() => {
      const saved=JSON.parse(localStorage.getItem('sceneDraftV2'));
      delete saved.photoAutoDisabled;
      localStorage.setItem('sceneDraftV2', JSON.stringify(saved));
    }""")
    page.reload()
    expect(page.locator("#quote")).to_have_value(late_row["text"])
    expect(page.locator("#imageOrigin")).to_have_text("제타 캐릭터 이미지")
    page.locator("#clear").click()
    page.evaluate("row=>fixturePick([row])", late_row)
    expect(page.locator("#quote")).to_have_value(late_row["text"])
    expect(page.locator("#imageOrigin")).to_have_text("제타 캐릭터 이미지")

    # The plot and the chat add to the same room list, regardless of the current scroll position.
    page.locator("#clear").click()
    roster_a = {"url": IMAGE + "?w=640", "character": "기록관"}
    roster_b = {"url": COVER, "character": "항해사"}
    roster_c = {"url": late_url, "character": "정비사"}
    page.evaluate("""([profile, full, visible, room]) => {
      fixtureRoomCanonical=profile;
      fixtureProfileImages=full;
      fixtureImages=visible;
      fixtureNavigate(room);
    }""", [PROFILE, [roster_a, roster_b], [{**roster_a, "url": IMAGE + "?w=64"}], ROOM_B])
    page.locator('[data-edit="art"]').click()
    candidates = page.locator('#imageCandidates button')
    expect(page.locator('#imageCandidateCount')).to_have_text('확인한 인물 2명')
    expect(page.locator('#imageCandidateHint')).to_contain_text('스크롤하면')
    session = page.wait_for_function('fixturePortraitSession').json_value()

    def scroll_portraits(room, images, token=session):
        page.evaluate("""([room, images, session]) => fixtureDeliver({type:'scene-portraits',
          room, images, session, version:SceneSite.version})""", [room, images, token])

    scroll_portraits(ROOM_B, [roster_b])
    expect(candidates).to_have_count(2)
    page.locator('#imageCandidates').get_by_role('button', name='항해사').click()
    expect(page.locator('#imageOrigin')).to_have_text('제타 캐릭터 이미지')
    unexpected_imports = []
    page.on('request', lambda request: unexpected_imports.append(request.url)
        if request.resource_type == 'fetch' and request.url == late_url else None)
    scroll_portraits(ROOM_B, [roster_c])
    expect(candidates).to_have_count(3)
    scroll_portraits(ROOM, [{**roster_c, 'character':'이전 방 인물'}])
    expect(candidates).to_have_count(3)
    expect(page.locator('#imageOrigin')).to_have_text('제타 캐릭터 이미지')
    assert not unexpected_imports

    # A button-only room still accumulates visible portraits, including after a profile has no photos.
    room_c = ROOM.replace('fixture-a', 'fixture-c')
    page.evaluate("""([room, portrait]) => {
      fixtureRoomCanonical='';
      fixtureProfileImages=[];
      fixtureImages=[portrait];
      fixtureNavigate(room);
    }""", [room_c, roster_c])
    page.locator('[data-edit="art"]').click()
    expect(candidates).to_have_text(['정비사'])
    page.locator('#getPlotArt').click()
    expect(page.locator('#plotArtStatus')).to_contain_text('인물 사진을 확인하지 못했어요')
    expect(candidates).to_have_text(['정비사'])
    page.evaluate("fixtureNavigate", room_c)
    page.locator('[data-edit="art"]').click()
    page.evaluate('actor => fixtureProfileImages=[actor]', roster_a)
    page.locator('#getPlotArt').click()
    expect(candidates).to_have_text(['정비사', '기록관'])
    page.evaluate("fixtureNavigate", ROOM_B)
    page.locator('[data-edit="art"]').click()
    expect(page.locator('#imageCandidateCount')).to_have_text('확인한 인물 3명')

    chat.close()

    page.close()
    print("PASS: panel fixture, permission grant and denial, click/drag and list interop, diagnostics, ordering and dedup, drafts, PNGs, room-to-profile credits, archive IDs and save modes, narration portrait, avatar filtering, thumbnail fallback, photo visibility and crop controls, button alignment at 300/360/510 px, select arrows, URL-only clipboard and private link rejection, discovery with and without tags, legacy archive reopening, and direct image pick, candidates, file upload and screen crop")
    print("PASS: image pick button contrast and Esc/toggle, background-only UI, background dim control, and capture denial, context menu retry and screenshot cleanup")
    print("PASS: early room transition, clean room switch, external tab pause, pending draft and Escape, save failure and retry, returning to original room, discard and welcome state, and in-flow plot profile exception")
    print("PASS: retrying photo attachment when a candidate appears, loading status, reopening an older unillustrated draft, and preserving deliberate deletion across reload")
    print("PASS: room-specific cumulative portraits, public profile navigation with partial or missing photos, scroll updates, duplicate thumbnails, unchanged selected image and stale room events")

with sync_playwright() as playwright:
    binary = os.environ.get("CHROMIUM_BIN")
    options = {"headless": True, "args": ["--disable-dev-shm-usage"], "timeout": 15000}
    if binary:
        options["executable_path"] = binary
    browser = playwright.chromium.launch(**options)
    try:
        adapter_test(browser)
        alternate_portrait_test(browser)
        grouped_speakers_test(browser)
        panel_test(browser)
    finally:
        browser.close()
