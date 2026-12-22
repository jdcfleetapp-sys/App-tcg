#!/usr/bin/env python3
"""Radar local de Amazon México para producto cerrado."""

from __future__ import annotations

import argparse
import os
import random
import re
import sys
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests
from dotenv import load_dotenv
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env.radar")

TITLE_BLACKLIST = (
    "vacia",
    "sin sobres",
    "solo caja",
    "proxy",
    "replica",
    "doradas",
    "custom",
    "lote",
    "usado",
    "abierta",
    "codigo",
    "acrilico",
    "protector",
    "funda",
    "sleeves",
)

WINDOWS_CHROME_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

CAPTCHA_MARKERS = (
    "captcha",
    "enter the characters you see",
    "escribe los caracteres",
    "robot check",
    "sorry, we just need to make sure you're not a robot",
)


def fold(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return stripped.lower()


def explicit_packs(name: str) -> int | None:
    patterns = (
        r"(\d+)\s*booster\s*packs?",
        r"(\d+)\s*packs?",
        r"(\d+)\s*sobres?",
        r"(\d+)\s*-\s*pack",
        r"(\d+)\s*pack\b",
    )
    for pattern in patterns:
        match = re.search(pattern, name)
        if not match:
            continue
        count = int(match.group(1))
        if 0 < count <= 100:
            return count
    return None


def has_upc(name: str) -> bool:
    return bool(re.search(r"\bupc\b", name) or "ultra-premium" in name or "ultra premium" in name)


def infer_type(name: str) -> str | None:
    if has_upc(name):
        return "UPC"
    if "elite trainer" in name or re.search(r"\betb\b", name):
        return "ETB"
    if "booster box" in name:
        return "Booster Box"
    if "booster bundle" in name:
        return "Booster Bundle"
    if "mini tin" in name or re.search(r"\btin\b", name) or "lata" in name or "poke ball" in name:
        return "Tin"
    if (
        "binder collection" in name
        or "coleccion con carpeta" in name
        or "poster collection" in name
        or "tech sticker" in name
        or "build & battle" in name
        or "build and battle" in name
    ):
        return "Collection"
    if "blister" in name or "booster pack" in name or re.search(r"\bsobre\b", name):
        return "Blister"
    return None


def exception_packs(name: str, language: str) -> int | None:
    jp = language == "JP"
    if (
        "30th" in name
        or "30 aniversario" in name
        or "30.º" in name
        or "30º" in name
        or "30.o" in name
    ) and has_upc(name):
        return 30
    if ("celebrations" in name or "25th" in name) and has_upc(name):
        return 25
    if "terapagos" in name and has_upc(name):
        return 18
    if "binder collection" in name or "coleccion con carpeta" in name:
        return 5
    if "poster collection" in name or "tech sticker" in name or "poke ball" in name:
        return 3
    if "build & battle stadium" in name or "build and battle stadium" in name:
        return 12
    if "build & battle" in name or "build and battle" in name:
        return 4
    if jp and "151" in name and "booster box" in name:
        return 20
    if jp and "booster box" in name and (
        "high class" in name
        or "terastal festival" in name
        or "shiny treasure" in name
        or "vstar universe" in name
    ):
        return 10
    return None


def standard_packs(name: str, language: str) -> int | None:
    if "booster box" in name:
        return 30 if language == "JP" else 36
    if "pokemon center" in name and ("elite trainer" in name or re.search(r"\betb\b", name)):
        return 11
    if "elite trainer" in name or re.search(r"\betb\b", name):
        return 9
    if "booster bundle" in name:
        return 6
    if has_upc(name):
        return 16
    if "mini tin" in name:
        return 2
    if re.search(r"\btin\b", name) or "lata" in name:
        return 4
    if "blister" in name or re.search(r"\bsobre\b", name) or "booster pack" in name:
        return 1
    return None


def infer_sealed_meta(product_name: str, language: str | None = None) -> dict[str, Any]:
    name = fold(product_name.strip())
    lang = (language or "").strip().upper()
    if not name:
        return {"productType": None, "packsCount": None}
    packs = explicit_packs(name)
    if packs is None:
        packs = exception_packs(name, lang)
    if packs is None:
        packs = standard_packs(name, lang)
    return {"productType": infer_type(name), "packsCount": packs}


def env_required(name: str) -> str:
    value = (os.getenv(name) or "").strip()
    if not value:
        raise SystemExit(f"Falta {name} en .env.radar")
    return value.rstrip("/")


def as_money(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        amount = float(value)
    except (TypeError, ValueError):
        return None
    return amount if amount == amount else None


def parse_price(raw: str) -> float | None:
    text = raw.replace("\xa0", " ").strip()
    if not text:
        return None
    cleaned = re.sub(r"[^\d,.\-]", "", text)
    if not cleaned:
        return None
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        parts = cleaned.split(",")
        cleaned = cleaned.replace(",", ".") if len(parts[-1]) == 2 else cleaned.replace(",", "")
    try:
        amount = float(cleaned)
    except ValueError:
        return None
    return amount if amount > 0 else None


def blocked_title(title: str) -> bool:
    folded = fold(title)
    return any(term in folded for term in TITLE_BLACKLIST)


def rest_headers(service_key: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }
    if extra:
        headers.update(extra)
    return headers


def fetch_watch_queries(base_url: str, service_key: str) -> list[dict[str, Any]]:
    response = requests.get(
        f"{base_url}/rest/v1/sealed_watch_queries",
        headers=rest_headers(service_key),
        params={
            "is_active": "eq.true",
            "source": "in.(all,amazon)",
            "select": "*",
        },
        timeout=30,
    )
    response.raise_for_status()
    rows = response.json()
    return rows if isinstance(rows, list) else []


def existing_product(base_url: str, service_key: str, external_id: str) -> dict[str, Any] | None:
    response = requests.get(
        f"{base_url}/rest/v1/sealed_products",
        headers=rest_headers(service_key),
        params={
            "external_id": f"eq.{external_id}",
            "select": "id,last_alerted_price_mxn",
        },
        timeout=30,
    )
    response.raise_for_status()
    rows = response.json()
    if isinstance(rows, list) and rows:
        return rows[0]
    return None


def upsert_product(base_url: str, service_key: str, payload: dict[str, Any]) -> str | None:
    response = requests.post(
        f"{base_url}/rest/v1/sealed_products",
        headers=rest_headers(
            service_key,
            {"Prefer": "resolution=merge-duplicates,return=representation"},
        ),
        params={"on_conflict": "external_id"},
        json=payload,
        timeout=30,
    )
    if not response.ok:
        print(f"  upsert falló ({response.status_code}): {response.text[:180]}")
        return None
    rows = response.json()
    if isinstance(rows, list) and rows and rows[0].get("id"):
        return str(rows[0]["id"])
    return None


def notify_telegram(base_url: str, service_key: str, product_id: str) -> bool:
    response = requests.post(
        f"{base_url}/functions/v1/notify-sealed-telegram",
        headers=rest_headers(service_key),
        json={"id": product_id},
        timeout=30,
    )
    if not response.ok:
        print(f"  telegram falló ({response.status_code}): {response.text[:180]}")
        return False
    body = response.json() if response.content else {}
    return bool(isinstance(body, dict) and body.get("sent") is True)


def page_has_captcha(page: Any) -> bool:
    try:
        text = fold(page.inner_text("body")[:4000])
    except Exception:
        text = ""
    html = fold(page.content()[:8000])
    blob = f"{text} {html}"
    return any(marker in blob for marker in CAPTCHA_MARKERS)


def extract_results(page: Any, affiliate_tag: str) -> list[dict[str, Any]]:
    cards = page.query_selector_all('div[data-component-type="s-search-result"][data-asin]')
    items: list[dict[str, Any]] = []
    for card in cards:
        if len(items) >= 25:
            break
        asin = (card.get_attribute("data-asin") or "").strip()
        if not asin:
            continue
        title_el = card.query_selector("h2 span") or card.query_selector("h2")
        title = (title_el.inner_text() if title_el else "").strip()
        price_el = card.query_selector("span.a-price span.a-offscreen")
        price = parse_price(price_el.inner_text() if price_el else "")
        image_el = card.query_selector("img.s-image")
        image = (image_el.get_attribute("src") if image_el else "") or ""
        card_text = fold(card.inner_text())
        trusted = bool(card.query_selector("i.a-icon-prime")) or (
            "enviado por amazon" in card_text or "amazon mexico" in card_text
        )
        href = f"https://www.amazon.com.mx/dp/{asin}"
        if affiliate_tag:
            href = f"{href}?tag={quote(affiliate_tag)}"
        items.append(
            {
                "asin": asin,
                "title": title,
                "price": price,
                "image": image,
                "url": href,
                "trusted": trusted,
            }
        )
    return items


def process_item(
    base_url: str,
    service_key: str,
    watch: dict[str, Any],
    item: dict[str, Any],
) -> str:
    title = str(item.get("title") or "").strip()
    price = item.get("price")
    asin = str(item.get("asin") or "").strip()
    if not title or not asin or not isinstance(price, (int, float)):
        return "skip"
    if blocked_title(title):
        return "skip"

    trusted = bool(item.get("trusted"))
    if watch.get("require_trusted_fulfillment") is True and not trusted:
        return "skip"

    language = str(watch.get("language") or "ES-LATAM")
    inferred = infer_sealed_meta(title, language)
    packs = inferred.get("packsCount")
    if not isinstance(packs, int) or packs <= 0:
        return "skip"

    min_pack = as_money(watch.get("min_price_per_pack_mxn")) or 75
    max_pack = as_money(watch.get("max_price_per_pack_mxn")) or 165
    per_pack = float(price) / packs
    if per_pack < min_pack or per_pack > max_pack:
        return "skip"

    external_id = f"AMZ-{asin}"
    existing = existing_product(base_url, service_key, external_id)
    last_alerted = as_money(existing.get("last_alerted_price_mxn") if existing else None)
    payload = {
        "external_id": external_id,
        "product_name": title[:180],
        "set_name": str(watch.get("query") or title)[:120],
        "product_type": inferred.get("productType") or "Collection",
        "language": language,
        "packs_count": packs,
        "best_price_mxn": float(price),
        "store_name": "Amazon MX",
        "affiliate_url": item.get("url"),
        "image_url": item.get("image") or None,
        "seller_badge": "Amazon MX" if trusted else "Amazon Tercero",
        "fulfillment_type": "amazon_mx" if trusted else "third_party",
        "country_code": "MX",
        "priority": "hot" if watch.get("priority") == "hot" else "normal",
        "in_stock": True,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    product_id = upsert_product(base_url, service_key, payload)
    if not product_id:
        return "error"

    should_alert = last_alerted is None or float(price) < last_alerted
    if should_alert:
        notify_telegram(base_url, service_key, product_id)
        return "alerted"
    return "saved"


def scan_once() -> None:
    base_url = env_required("SUPABASE_URL")
    service_key = env_required("SUPABASE_SERVICE_ROLE_KEY")
    affiliate_tag = (os.getenv("AMAZON_AFFILIATE_TAG") or "").strip()
    watches = fetch_watch_queries(base_url, service_key)
    print(f"{datetime.now().isoformat(timespec='seconds')} · {len(watches)} búsquedas Amazon/Todas")
    if not watches:
        return

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            locale="es-MX",
            timezone_id="America/Mexico_City",
            user_agent=WINDOWS_CHROME_UA,
            viewport={"width": 1366, "height": 900},
        )
        page = context.new_page()
        try:
            for index, watch in enumerate(watches):
                query = str(watch.get("query") or "").strip()
                if not query:
                    continue
                if index > 0:
                    time.sleep(random.uniform(2.5, 5.0))
                url = f"https://www.amazon.com.mx/s?k={quote(query)}&s=date-desc-rank"
                print(f"Buscando: {query}")
                try:
                    page.goto(url, wait_until="domcontentloaded", timeout=45000)
                    page.wait_for_timeout(1500)
                    if page_has_captcha(page):
                        cooldown = random.uniform(90, 150)
                        print(f"  CAPTCHA detectado. Enfriamiento de {int(cooldown)} s.")
                        time.sleep(cooldown)
                        continue
                    items = extract_results(page, affiliate_tag)
                    saved = 0
                    alerted = 0
                    skipped = 0
                    for item in items:
                        result = process_item(base_url, service_key, watch, item)
                        if result == "alerted":
                            saved += 1
                            alerted += 1
                        elif result == "saved":
                            saved += 1
                        else:
                            skipped += 1
                    print(f"  {len(items)} resultados · {saved} guardados · {alerted} alertas · {skipped} omitidos")
                except PlaywrightTimeout:
                    print(f"  timeout en {query}")
                except Exception as error:  # noqa: BLE001
                    print(f"  error en {query}: {error}")
        finally:
            context.close()
            browser.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Radar local de Amazon MX")
    parser.add_argument("--once", action="store_true", help="Corre un solo ciclo y termina")
    args = parser.parse_args()
    interval = int(os.getenv("RADAR_INTERVAL_SECONDS") or "300")
    if interval < 30:
        interval = 30

    while True:
        try:
            scan_once()
        except Exception as error:  # noqa: BLE001
            print(f"Ciclo falló: {error}")
        if args.once:
            break
        wait = interval + random.uniform(0, 25)
        print(f"Siguiente ciclo en {int(wait)} s")
        time.sleep(wait)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Radar detenido.")
        sys.exit(0)
