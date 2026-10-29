"""Windows Edge automation harness for Dlite Util.

Run this with Windows Python (not WSL Python), because it launches Windows Edge.
The extension copy and the dedicated Edge profile live under LOCALAPPDATA.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import parse_qs

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright

BASE = "https://dlt.kitetu.com"
LOCAL = Path(os.environ.get("LOCALAPPDATA", r"C:\Users\arajun\AppData\Local"))
ROOT = LOCAL / "DliteAutomation"
EXT = Path(os.environ.get("DLT_EXT_DIR", str(ROOT / "extension")))
PROFILE = Path(os.environ.get("DLT_EDGE_PROFILE", str(ROOT / "TestAccountProfile")))
STATUS = Path(os.environ.get("DLT_EDGE_STATUS", str(ROOT / "status.json")))


def write_status(**data: object) -> None:
    data["ts"] = time.strftime("%Y-%m-%d %H:%M:%S")
    STATUS.parent.mkdir(parents=True, exist_ok=True)
    STATUS.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(data, ensure_ascii=False))


def launch(p):
    return p.chromium.launch_persistent_context(
        user_data_dir=str(PROFILE),
        channel="msedge",
        headless=False,
        no_viewport=True,
        args=[
            f"--disable-extensions-except={EXT}",
            f"--load-extension={EXT}",
        ],
    )


def first_page(context):
    return context.pages[0] if context.pages else context.new_page()


def is_logged_in(page) -> str | None:
    return page.evaluate(
        "() => document.querySelector('#ego')?.dataset.kno || null"
    )


def cmd_login(args) -> None:
    with sync_playwright() as p:
        context = launch(p)
        page = first_page(context)
        page.goto(BASE + "/", wait_until="domcontentloaded")

        ego = is_logged_in(page)
        if ego:
            print("ALREADY_LOGGED_IN", ego)
            write_status(state="logged_in", ego=ego)
            context.close()
            return

        print("WAITING_FOR_LOGIN: Edgeウィンドウでデライトにログインしてください")
        write_status(state="waiting_login")
        try:
            page.wait_for_selector(
                "#ego[data-kno], a#sgn_drw",
                timeout=args.timeout * 1000,
            )
        except PlaywrightTimeoutError:
            print("LOGIN_TIMEOUT")
            write_status(state="login_timeout")
            context.close()
            return

        page.wait_for_timeout(1000)
        ego = is_logged_in(page)
        print("LOGGED_IN", ego or "(ego element not found)")
        write_status(state="logged_in", ego=ego)
        context.close()


def cmd_register(args) -> None:
    import secrets

    password = secrets.token_urlsafe(24)
    result_path = ROOT / "registration.json"

    with sync_playwright() as p:
        context = launch(p)
        page = first_page(context)
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#fld_kno", timeout=15000)
        page.wait_for_function(
            "() => (document.querySelector('#fld_kno')?.value || '').length > 0",
            timeout=15000,
        )

        candidate = page.input_value("#fld_kno").strip()
        page.fill("#fld_pw_new", password)
        page.fill("#fld_pw_cfm", password)
        page.wait_for_function(
            "() => { const b = document.querySelector('#btn_lgi'); return !!b && !b.disabled; }",
            timeout=10000,
        )

        try:
            with page.expect_navigation(timeout=30000):
                page.click("#btn_lgi")
        except PlaywrightTimeoutError:
            pass

        page.wait_for_timeout(2500)
        body_text = page.inner_text("body")[:1500]
        title = page.title()

        # 登録後のセッションを確認するため、いったんトップへ戻る。
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        ego = page.evaluate(
            "() => document.querySelector('#ego')?.dataset.kno || null"
        )
        has_draw = page.query_selector("a#sgn_drw") is not None
        registered = bool(ego) or has_draw
        ego_plain = candidate[2:] if candidate.startswith("K#") else candidate

        if registered and not ego:
            ego = f"K#{ego_plain}"
        if not registered:
            ego = None

        data = {
            "state": "registered" if registered else "register_failed",
            "ego": ego,
            "candidate": candidate,
            "kno": f"KNo.{ego_plain}" if registered else None,
            "password": password,
            "url": page.url,
            "title": title,
            "body_text": body_text,
            "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }
        result_path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(
            json.dumps(
                {
                    "state": data["state"],
                    "ego": data["ego"],
                    "kno": data["kno"],
                    "url": data["url"],
                    "title": data["title"],
                    "registration_file": str(result_path),
                },
                ensure_ascii=False,
            )
        )
        write_status(state=data["state"], ego=data["ego"], kno=data["kno"])
        context.close()


def ensure_extension(page) -> None:
    try:
        page.wait_for_function(
            "() => localStorage.getItem('dlt_util_enabled') !== null",
            timeout=10000,
        )
    except PlaywrightTimeoutError:
        raise RuntimeError(
            "Dlite Util の content script が読み込まれていません。"
            "拡張機能のコピーとEdgeの起動引数を確認してください。"
        )


def cmd_check(args) -> None:
    with sync_playwright() as p:
        context = launch(p)
        page = first_page(context)
        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        ensure_extension(page)
        info = page.evaluate(
            """() => ({
                url: location.href,
                ego: document.querySelector('#ego')?.dataset.kno || null,
                ext: localStorage.getItem('dlt_util_enabled'),
                title: document.title
            })"""
        )
        print(json.dumps(info, ensure_ascii=False, indent=2))
        write_status(state="check", **info)
        context.close()


def cmd_draw(args) -> None:
    """Draw a test memo. The network guard rejects any create without upub=14."""
    with sync_playwright() as p:
        context = launch(p)
        page = first_page(context)
        creates: list[dict] = []
        blocked: list[str] = []

        def handle_route(route):
            request = route.request
            if (
                request.method == "POST"
                and "fmt=stt" in request.url
                and (request.post_data or "")
            ):
                params = parse_qs(request.post_data or "")
                # 引き入れ (fg_drg_in/bg_drg_in) は作成ではないので対象外
                if not params.get("fg_drg_in") and "knm" in params:
                    creates.append(params)
                    if params.get("upub") != ["14"]:
                        blocked.append(request.post_data or "")
                        route.abort()
                        return
            route.continue_()

        page.route("**/*", handle_route)
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_timeout(1500)

        ego = page.evaluate(
            "() => document.querySelector('#ego')?.dataset.kno || null"
        )
        if not ego:
            print("LOGIN_REQUIRED")
            write_status(state="draw_login_required")
            context.close()
            return
        ego_plain = ego[2:] if ego.startswith("K#") else ego

        page.click("a#sgn_drw")
        page.wait_for_selector("#drw input.knm", timeout=10000)
        page.fill("#drw input.knm", args.name)
        page.fill("#drw textarea.src", args.dln)

        # 可視性ボタンは通常ミニ表示で隠れているため、公式クライアントの
        # set_upub(14) を使う。使えない場合は .seld クラスを直接付け替える。
        page.evaluate(
            """() => {
                try {
                    if (typeof ae !== 'undefined' && ae.DG?.main?.own_oln_new) {
                        ae.DG.main.own_oln_new.set_upub(14);
                        return true;
                    }
                } catch (e) {}
                const upub = document.querySelector('#drw .upub');
                if (!upub) return false;
                upub.querySelectorAll('button').forEach(b => b.classList.remove('seld'));
                const privateBtn = upub.querySelector('.upub_14');
                if (!privateBtn) return false;
                privateBtn.classList.add('seld');
                return true;
            }"""
        )
        page.wait_for_timeout(300)

        selected_value = page.evaluate(
            "() => document.querySelector('#drw .upub .seld')?.value || null"
        )
        if selected_value != "14":
            print("UPUB14_NOT_SELECTED", selected_value)
            write_status(state="draw_upub_not_selected", value=selected_value)
            context.close()
            return

        page.click("#drw button.sv")
        page.wait_for_timeout(args.wait * 1000)
        try:
            page.wait_for_load_state("domcontentloaded", timeout=15000)
        except PlaywrightTimeoutError:
            pass

        if blocked:
            print("BLOCKED_NON_PRIVATE_CREATE", blocked[:3])
            write_status(state="draw_blocked", blocked=blocked)
            context.close()
            return

        page.goto(BASE + "/?kw=K%23" + ego_plain, wait_until="domcontentloaded")
        page.wait_for_timeout(2000)
        memo = page.evaluate(
            """() => {
                const a = document.querySelector('article.mg.oln[data-kno]');
                return a ? {
                    kno: a.dataset.kno,
                    knm: a.querySelector('.ikon .knm')?.getAttribute('data-src')
                        ?? a.querySelector('.ikon .knm')?.textContent ?? null,
                    dln: a.querySelector('.dln')?.getAttribute('data-src')
                        ?? a.querySelector('.dln')?.textContent ?? null
                } : null;
            }"""
        )
        print("CREATES:", len(creates), "upub:", [c.get("upub") for c in creates])
        print("MEMO:", json.dumps(memo, ensure_ascii=False))
        write_status(
            state="draw_done",
            memo=memo,
            create_upubs=[c.get("upub") for c in creates],
        )
        context.close()


def cmd_edit_delete(args) -> None:
    """Open the redraw screen, click the injected official-style delete button twice."""
    with sync_playwright() as p:
        context = launch(p)
        page = first_page(context)

        def on_dialog(dialog):
            print("DIALOG:", dialog.message)
            dialog.accept()

        page.on("dialog", on_dialog)
        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        ensure_extension(page)

        page.dblclick("article.mg.oln[data-kno] .dln", modifiers=["Control"])
        page.wait_for_selector(
            "article.mg.oln[data-kno] .etc button.sv", timeout=10000
        )
        page.wait_for_selector(
            "article.mg.oln[data-kno] .dlt-util-delete", timeout=10000
        )

        btn = "article.mg.oln[data-kno] .dlt-util-delete"
        print("BUTTON:", page.inner_text(btn))
        page.click(btn)
        page.wait_for_timeout(300)
        print("ARMED:", page.inner_text(btn))
        page.click(btn)
        page.wait_for_timeout(args.wait * 1000)

        memo_json = args.url.split("?")[0] + "?fmt=JSON"
        result = page.evaluate(
            """async (url) => {
                const r = await fetch(url, {credentials: 'include'});
                return {status: r.status, text: (await r.text()).slice(0, 200)};
            }""",
            memo_json,
        )
        print("AFTER_URL:", page.url)
        print("MEMO:", json.dumps(result, ensure_ascii=False))
        write_status(state="edit_delete_done", memo=result)
        context.close()


def cmd_delete(args) -> None:
    with sync_playwright() as p:
        context = launch(p)
        page = first_page(context)
        dialogs: list[str] = []

        def on_dialog(dialog):
            print("DIALOG:", dialog.message)
            dialogs.append(dialog.message)
            dialog.accept()

        page.on("dialog", on_dialog)
        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        ensure_extension(page)

        before = page.evaluate(
            """() => {
                const m = location.pathname.match(/^\\/KNo\\.([0-9A-Z]+)\\/([0-9A-Z-]+)/i);
                const article = document.querySelector('article.mg.oln[data-kno]');
                return {
                    url: location.href,
                    ego: document.querySelector('#ego')?.dataset.kno || null,
                    kno: m ? `K#${m[1].toUpperCase()}/${m[2].toUpperCase()}` : null,
                    knm_src: article?.querySelector('.ikon .knm')?.getAttribute('data-src') ?? null,
                    knm_text: article?.querySelector('.ikon .knm')?.textContent ?? null,
                    dln_src: article?.querySelector('.dln')?.getAttribute('data-src') ?? null,
                    dln_text: article?.querySelector('.dln')?.textContent ?? null
                };
            }"""
        )
        print("BEFORE:", json.dumps(before, ensure_ascii=False, indent=2))
        if not before.get("kno"):
            print("NO_TARGET")
            write_status(state="delete_no_target", before=before, dialogs=dialogs)
            context.close()
            return

        page.evaluate(
            "kno => window.postMessage("
            "{source: 'dlt-util-bridge', type: 'dlt-util-delete', kno}, '*')",
            before["kno"],
        )

        # 削除リクエスト + alert + 一覧への遷移を待つ
        page.wait_for_timeout(args.wait * 1000)
        try:
            page.wait_for_load_state("domcontentloaded", timeout=15000)
        except PlaywrightTimeoutError:
            pass
        page.wait_for_timeout(1000)

        memo_json_url = before["url"].split("?")[0] + "?fmt=JSON"
        after = page.evaluate(
            """async (url) => {
                const r = await fetch(url, {credentials: 'include'});
                return {
                    page_url: location.href,
                    ego: document.querySelector('#ego')?.dataset.kno || null,
                    memo_status: r.status,
                    memo_text: (await r.text()).slice(0, 200)
                };
            }""",
            memo_json_url,
        )
        print("AFTER:", json.dumps(after, ensure_ascii=False, indent=2))
        write_status(state="delete_done", before=before, after=after, dialogs=dialogs)
        context.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Dlite Util Edge automation")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_login = sub.add_parser("login", help="open Edge and wait for manual Delite login")
    p_login.add_argument("--timeout", type=int, default=600)
    p_login.set_defaults(func=cmd_login)

    p_register = sub.add_parser(
        "register",
        help="create a throwaway test account (all test posts must use upub=14)",
    )
    p_register.set_defaults(func=cmd_register)

    p_check = sub.add_parser("check", help="open a page and print extension/login state")
    p_check.add_argument("--url", default=BASE + "/")
    p_check.set_defaults(func=cmd_check)

    p_draw = sub.add_parser(
        "draw",
        help="draw a test memo; refuses any request whose upub is not 14",
    )
    p_draw.add_argument(
        "--name",
        default="Dlite Util テスト " + time.strftime("%Y-%m-%d %H:%M:%S"),
    )
    p_draw.add_argument(
        "--dln",
        default="Dlite Util の自動テスト用輪郭です（未公開）。",
    )
    p_draw.add_argument("--wait", type=int, default=20)
    p_draw.set_defaults(func=cmd_draw)

    p_edit_delete = sub.add_parser(
        "edit-delete",
        help="open the redraw screen and click the injected delete button twice",
    )
    p_edit_delete.add_argument("--url", required=True)
    p_edit_delete.add_argument("--wait", type=int, default=6)
    p_edit_delete.set_defaults(func=cmd_edit_delete)

    p_delete = sub.add_parser("delete", help="trigger the delete button flow on a memo page")
    p_delete.add_argument("--url", required=True)
    p_delete.add_argument("--wait", type=int, default=15)
    p_delete.set_defaults(func=cmd_delete)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
