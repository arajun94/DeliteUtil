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

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright

BASE = "https://dlt.kitetu.com"
LOCAL = Path(os.environ.get("LOCALAPPDATA", r"C:\Users\arajun\AppData\Local"))
ROOT = LOCAL / "DliteAutomation"
EXT = Path(os.environ.get("DLT_EXT_DIR", str(ROOT / "extension")))
PROFILE = Path(os.environ.get("DLT_EDGE_PROFILE", str(ROOT / "EdgeProfile")))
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

        # 編集リクエスト + alert + reload を待つ
        page.wait_for_timeout(args.wait * 1000)
        try:
            page.wait_for_load_state("domcontentloaded", timeout=15000)
        except PlaywrightTimeoutError:
            pass
        page.wait_for_timeout(1000)

        after = page.evaluate(
            """() => {
                const article = document.querySelector('article.mg.oln[data-kno]');
                return {
                    url: location.href,
                    ego: document.querySelector('#ego')?.dataset.kno || null,
                    knm_src: article?.querySelector('.ikon .knm')?.getAttribute('data-src') ?? null,
                    knm_text: article?.querySelector('.ikon .knm')?.textContent ?? null,
                    dln_src: article?.querySelector('.dln')?.getAttribute('data-src') ?? null,
                    dln_text: article?.querySelector('.dln')?.textContent ?? null
                };
            }"""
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

    p_check = sub.add_parser("check", help="open a page and print extension/login state")
    p_check.add_argument("--url", default=BASE + "/")
    p_check.set_defaults(func=cmd_check)

    p_delete = sub.add_parser("delete", help="trigger the delete button flow on a memo page")
    p_delete.add_argument("--url", required=True)
    p_delete.add_argument("--wait", type=int, default=15)
    p_delete.set_defaults(func=cmd_delete)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
