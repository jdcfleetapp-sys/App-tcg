#!/usr/bin/env python3
"""Radar local de Amazon México para producto cerrado."""

from __future__ import annotations

import argparse
import io
import json
import logging
import os
import random
import re
import subprocess
import sys
import threading
import time
import unicodedata
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests
from dotenv import load_dotenv
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PROFILE_DIR = ROOT / ".radar-chrome-profile"
DEBUG_FILE = ROOT / "logs" / "amazon_debug.json"
SELLER_CACHE_FILE = ROOT / "logs" / "amazon_sellers.json"
RADAR_STATE_FILE = ROOT / "logs" / "amazon_radar_state.json"
SELLER_CACHE_HOURS = 24
# La base marca agotado lo `hot` a las 36 h sin verlo (migración 024). Con una pausa mayor que esto,
# "agotado" puede significar solo que el radar estuvo apagado.
BLIND_GAP_HOURS = 35
DEFAULT_MIN_PER_PACK = 75
DEFAULT_MAX_PER_PACK = 165
LOG_MAX_BYTES = 1_000_000
LOG_BACKUPS = 2
MAX_SELLER_CHECKS = 8
# Sin avanzar este tiempo, el radar se da por colgado. Las pausas normales duran minutos.
STALL_SECONDS = 900
# Los lanzadores reconocen este código y vuelven a abrir el radar.
EXIT_STALLED = 75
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
    "beyblade",
    "topps",
    "ravensburger",
    "rompecabezas",
    "puzzle",
    "toploader",
    "deck box",
    "caja para cartas",
    "bolsa para accesorios",
    "league battle deck",
    "starter set",
    "carpetas",
    "tarjetas coleccionables",
)

WINDOWS_CHROME_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

# (español LATAM, inglés, otros nombres). El título manda: sin coincidencia no hay expansión.
SETS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("Puños Fluidos", "Puños Fluidos", ()),
    ("Dominio Delta", "Delta Reign", ()),
    ("Tinieblas Umbrías", "Pitch Black", ("Oscuridad Absoluta",)),
    ("Caos Creciente", "Chaos Rising", ()),
    ("Equilibrio Perfecto", "Perfect Order", ()),
    ("Ascenso Heroico", "Ascended Heroes", ("Héroes Ascendentes",)),
    ("Llamaradas Fantasmales", "Phantasmal Flames", ("Fuegos Fantasmales",)),
    ("Fulgor Negro y Llama Blanca", "Black Bolt & White Flare", ("Black Bolt", "White Flare", "Fulgor Negro", "Llama Blanca")),
    ("Rivales Predestinados", "Destined Rivals", ()),
    ("Aventuras Compartidas", "Journey Together", ("Juntos de Aventuras",)),
    ("Evoluciones Prismáticas", "Prismatic Evolutions", ()),
    ("Chispas Fulgurantes", "Surging Sparks", ()),
    ("Corona Astral", "Stellar Crown", ("Astral Crown",)),
    ("Fábula Sombría", "Shrouded Fable", ()),
    ("Mascarada Crepuscular", "Twilight Masquerade", ()),
    ("Fuerzas Temporales", "Temporal Forces", ()),
    ("Destinos de Paldea", "Paldean Fates", ()),
    ("Brecha Paradójica", "Paradox Rift", ()),
    ("151", "151", ()),
    ("Llamas Obsidianas", "Obsidian Flames", ()),
    ("Evoluciones en Paldea", "Paldea Evolved", ()),
    ("Cénit Supremo", "Crown Zenith", ()),
    ("Tempestad Plateada", "Silver Tempest", ()),
    ("Origen Perdido", "Lost Origin", ()),
    ("Resplandor Astral", "Astral Radiance", ()),
    ("Astros Brillantes", "Brilliant Stars", ()),
    ("Golpe Fusión", "Fusion Strike", ()),
    ("Cielos Evolutivos", "Evolving Skies", ()),
    ("Reinado Escalofriante", "Chilling Reign", ()),
    ("Storm Emeralda", "Storm Emeralda", ("Storm Emerald",)),
    ("Terastal Festival", "Terastal Festival", ()),
)
ANNIVERSARY_SET = ("Celebración 30.º Aniversario", "30th Celebration")
ANNIVERSARY_PATTERN = re.compile(r"\b30 ?(th|o|a)? (anniversary|celebration|aniversario|celebracion)\b|\bcelebracion (del )?30\b|\b30th\b")

SHIPPER_SELECTORS = (
    "#fulfillerInfoFeature_feature_div",
    "#merchantInfoFeature_feature_div",
    "#tabular-buybox",
    "#merchant-info",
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


MONTHS = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


def release_date(card_text: str) -> str | None:
    """Fecha de `Este producto saldrá a la venta el 5 de febrero de 2027`, en ISO."""
    match = re.search(r"saldra a la venta el (\d{1,2}) de ([a-z]{3})[a-z]* de (\d{4})", " ".join(card_text.split()))
    if not match or match.group(2) not in MONTHS:
        return None
    try:
        return datetime(int(match.group(3)), MONTHS.index(match.group(2)) + 1, int(match.group(1))).date().isoformat()
    except ValueError:
        return None


# Sin oferta principal el precio que se había guardado ya no existe.
SOLD_OUT_PATTERN = re.compile(r"no hay ofertas destacadas|no disponible por el momento|actualmente no disponible|currently unavailable")


def words(value: str) -> str:
    """Título plegado, con º/ª como letra y sin puntuación: `30.º` → `30 o`."""
    text = fold(value).replace("º", "o").replace("°", "o").replace("ª", "a")
    return " ".join(re.sub(r"[^a-z0-9+]+", " ", text).split())


def find_sets(title: str) -> list[tuple[str, str]]:
    # `151 cartas` es una cantidad, no la expansión 151.
    text = re.sub(r"\b151 (cartas|tarjetas|cards|piezas)\b", " ", f" {words(title)} ")
    found: list[tuple[str, str]] = []
    for spanish, english, others in SETS:
        if any(f" {words(alias)} " in text for alias in (spanish, english, *others)):
            found.append((spanish, english))
    if ANNIVERSARY_PATTERN.search(text):
        found.append(ANNIVERSARY_SET)
    return found


def infer_set_name(title: str, language: str) -> str | None:
    """Expansión que nombra el título. Con dos (combos) o ninguna, no se adivina."""
    found = find_sets(title)
    if len(found) != 1:
        return None
    spanish, english = found[0]
    return spanish if language == "ES-LATAM" else english


FILLER_PATTERNS = (
    r"\(?\s*producto\s+en\s+espa[nñ]ol(\s+de)?(\s+(latinoamericano|latinoam[eé]rica|lationamerica|latino))?\s*\)?",
    r"\bjuego\s+de\s+cartas\s+coleccionables\b(\s+pok[eé]mon\b)?",
    r",\s*1\s+pieza\b",
    r"\bde\s+jcc\b",
)


# `Pokémon`, `Pokémon TCG:`, `Pokémon JCC`… al inicio. `Pokémon Center` y `Pokémon Card 151` sí dicen algo del producto.
BRAND_PREFIX = re.compile(r"^\s*pok[eé]mon\b(?!\s+(?:cent(?:er|ro)|card\s+151)\b),?(?:\s+(?:tcg|jcc)\b)?\s*[:\-–—|]?\s*", re.IGNORECASE)
TITLE_EDGES = " -–—|,:;"


def clean_amazon_title(title: str) -> str:
    """Quita el relleno de Amazon y pone la expansión primero: `Dominio Delta – Paquete de Sobres`."""
    original = " ".join(title.split())
    text = original
    for pattern in FILLER_PATTERNS:
        text = re.sub(pattern, " ", text, flags=re.IGNORECASE)
    text = BRAND_PREFIX.sub("", text)
    text = re.sub(r"(\bsobres?)\s+de\s+refuerzo\b", r"\1", text, flags=re.IGNORECASE)
    text = re.sub(r"\bjcc\b", " ", text, flags=re.IGNORECASE)
    text = lead_with_set(mark_english_parts(tidy_title(text)))
    return text if len(text) >= 8 else original


def mark_english_parts(title: str) -> str:
    """En un combo de dos idiomas, dice qué parte viene en inglés: sin eso dos combos distintos parecen el mismo."""
    parts = title.split("+")
    found = find_sets(title)
    if len(parts) < 2 or len(found) != 1 or found[0][0] == found[0][1]:
        return title
    spanish, english = (f" {words(name)} " for name in found[0])
    texts = [f" {words(part)} " for part in parts]
    if not any(spanish in text for text in texts):
        return title
    return " + ".join(
        f"{part.strip()} (en inglés)" if english in text and spanish not in text else part.strip()
        for part, text in zip(parts, texts)
    )


def tidy_title(text: str) -> str:
    text = re.sub(r"\(\s*\)", " ", text)
    return re.sub(r"\s+([,.;:)])", r"\1", " ".join(text.split())).strip(TITLE_EDGES)


def lead_with_set(title: str) -> str:
    """Mueve la expansión al principio. Con dos, ninguna o `151` (también es un número) no toca nada."""
    found = find_sets(title)
    if len(found) != 1 or found[0] == ANNIVERSARY_SET or found[0][0] == "151":
        return title
    names = next((spanish, english, *others) for spanish, english, others in SETS if (spanish, english) == found[0])
    lead = ""
    rest = title
    for name in names:
        pattern = re.compile(
            r"(?:\bde\s+)?(?:\b(?:megaevoluci[oó]n|mega evolution)\s*[-–—]?\s*)?\b" + re.escape(name) + r"\b", re.IGNORECASE
        )
        if pattern.search(rest):
            lead = lead or name
            rest = pattern.sub(" ", rest)
    rest = tidy_title(rest)
    return f"{lead} – {rest}" if lead and rest else title


def explicit_packs(name: str) -> int | None:
    patterns = (
        # Sin letras, dígitos ni punto antes: `SV3 Booster Pack` es un código, no 3 sobres.
        r"(?<![a-z\d.])(\d+)\s*booster\s*packs?",
        r"(?<![a-z\d.])(\d+)\s*packs?",
        r"(?<![a-z\d.])(\d+)\s*sobres?",
        r"(?<![a-z\d.])(\d+)\s*-\s*pack",
    )
    for pattern in patterns:
        match = re.search(pattern, name)
        if not match:
            continue
        count = int(match.group(1))
        if 0 < count <= 100:
            return count
    return None


CONTAINER_PATTERN = re.compile(
    r"\b(caja|box|blister|tin|tins|latas?|minilatas?|hojalata|bundle|collection|coleccion|display|upc|etb)\b"
    r"|\bpaquete de sobres\b|\bpoke ball\b"
)
SINGLE_PACK_PATTERN = re.compile(
    r"\b1 paquete\b|\b10 (tarjetas|cartas)\b|\b5 (tarjetas|cartas) por paquete\b"
    r"|\bbooster packs?\b|\bsleeved booster\b|\bpaquete de refuerzo\b|\b1 sobre\b"
)


def is_single_pack(title: str) -> bool:
    """Sobre suelto: sin caja, blíster, lata, bundle ni 3 o más sobres en el título."""
    name = fold(title)
    if re.search(r"\bsobres? (sueltos?|individual(es)?)\b", name):
        return True
    if CONTAINER_PATTERN.search(name) or (explicit_packs(name) or 0) >= 3:
        return False
    return bool(SINGLE_PACK_PATTERN.search(name))


def has_upc(name: str) -> bool:
    return bool(re.search(r"\bupc\b", name) or "ultra-premium" in name or "ultra premium" in name)


def infer_type(name: str) -> str | None:
    if has_upc(name):
        return "UPC"
    if "elite trainer" in name or "caja de entrenador" in name or re.search(r"\betb\b", name):
        return "ETB"
    full_box = re.search(r"\bcaja de (\d+) sobres\b", name)
    if (
        "booster box" in name
        or ("paquete de expansion" in name and "box" in name)
        or (full_box and int(full_box.group(1)) >= 18)
    ):
        return "Booster Box"
    if "booster bundle" in name or "paquete de sobres de refuerzo" in name or "paquete de sobres" in name:
        return "Booster Bundle"
    if "minilata" in name or "mini tin" in name or re.search(r"\b(tins?|latas?|hojalata)\b", name) or "poke ball" in name:
        return "Tin"
    if (
        "binder collection" in name
        or "coleccion con carpeta" in name
        or "poster collection" in name
        or "coleccion de posteres" in name
        or "knock out collection" in name
        or ("premium collection" in name and not has_upc(name))
        or "tech sticker" in name
        or "build & battle" in name
        or "build and battle" in name
        or "combina y combate" in name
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
    if (
        "poster collection" in name
        or "coleccion de posteres" in name
        or "tech sticker" in name
        or "poke ball" in name
    ):
        return 3
    if "knock out collection" in name:
        return 2
    if re.search(r"\b(3|three)[- ]booster blister", name):
        return 3
    if "premium collection" in name and not has_upc(name):
        return 6
    if "build & battle stadium" in name or "build and battle stadium" in name:
        return 12
    if "build & battle" in name or "build and battle" in name or "combina y combate" in name:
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
    if "booster box" in name or ("paquete de expansion" in name and "box" in name):
        return 30 if language == "JP" or ("paquete de expansion" in name and "box" in name) else 36
    if "pokemon center" in name and (
        "elite trainer" in name or "caja de entrenador" in name or re.search(r"\betb\b", name)
    ):
        return 11
    if "elite trainer" in name or "caja de entrenador" in name or re.search(r"\betb\b", name):
        return 9
    if "booster bundle" in name or "paquete de sobres de refuerzo" in name or "paquete de sobres" in name:
        return 6
    if has_upc(name):
        return 16
    if "minilata" in name or "mini lata" in name or "mini tin" in name or "miniatura de hojalata" in name:
        return 2
    if re.search(r"\b(tins?|latas?|hojalata)\b", name):
        return 4
    if "blister" in name or re.search(r"\bsobre\b", name) or "booster pack" in name:
        return 1
    return None


def infer_combo(product_name: str, language: str) -> dict[str, Any] | None:
    """Suma los sobres de un paquete `A + B`. Si una parte sellada no se entiende, no adivina."""
    total = 0
    types: set[str] = set()
    for part in product_name.split("+"):
        meta = infer_sealed_meta(part, language)
        if meta["packsCount"]:
            total += meta["packsCount"]
            types.add(meta["productType"] or "Collection")
        elif CONTAINER_PATTERN.search(fold(part)):
            return {"productType": "Collection", "packsCount": None}
    if not total:
        return None
    return {"productType": types.pop() if len(types) == 1 else "Collection", "packsCount": total}


def infer_sealed_meta(product_name: str, language: str | None = None) -> dict[str, Any]:
    name = fold(product_name.strip())
    lang = (language or "").strip().upper()
    if not name:
        return {"productType": None, "packsCount": None}
    if "+" in name:
        combo = infer_combo(product_name, lang)
        if combo:
            return combo
    if is_single_pack(product_name):
        return {"productType": "Blister", "packsCount": 1}
    packs = explicit_packs(name)
    if packs is None:
        packs = exception_packs(name, lang)
    if packs is None:
        packs = standard_packs(name, lang)
    return {"productType": infer_type(name), "packsCount": packs}


def detect_language(title: str, fallback: str) -> str:
    name = fold(title)
    if "paquete de expansion" in name and "box" in name:
        return "JP"
    if re.search(r"\bjapon(es|esa|eses|esas)\b|\bjapanese\b|\bjp\b|\b5 (cartas|tarjetas) por paquete\b", name):
        return "JP"
    if any(
        marker in name
        for marker in ("espanol", "jcc", "megaevolucion", "caja de entrenador", "paquete de sobres")
    ):
        return "ES-LATAM"
    sets = find_sets(title)
    text = f" {words(title)} "
    if any(spanish != english and f" {words(spanish)} " in text for spanish, english in sets):
        return "ES-LATAM"
    # Códigos japoneses (sv3, sv4a, s12a, m2a). `SV 8.5` es numeración occidental.
    if not sets and re.search(r"\b(sv\d{1,2}[a-z]?|s\d{1,2}[a-z]|m\d[a-z])\b(?!\.\d)", name):
        return "JP"
    if any(f" {words(english)} " in text for spanish, english in sets if spanish != english):
        return "EN"
    return fallback or "ES-LATAM"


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


class Watchdog:
    """Cierra el proceso si deja de avanzar; el lanzador lo vuelve a abrir.

    Playwright puede quedarse esperando a Chrome sin límite de tiempo, y un hilo colgado
    no se puede interrumpir desde Python: hay que terminar el proceso.
    """

    TICK = 15

    def __init__(self) -> None:
        self.last = time.monotonic()

    def beat(self) -> None:
        self.last = time.monotonic()

    def start(self, limit: float, exit_code: int) -> None:
        self.beat()
        threading.Thread(target=self.watch, args=(limit, exit_code), daemon=True).start()

    def watch(self, limit: float, exit_code: int) -> None:
        tick = time.monotonic()
        while True:
            time.sleep(self.TICK)
            now = time.monotonic()
            if now - tick > self.TICK * 4:
                self.beat()  # la PC estuvo suspendida: no cuenta como cuelgue
            tick = now
            if now - self.last > limit:
                break
        try:
            print(f"Radar colgado: {int(limit // 60)} min sin avanzar. Lo cierro para reiniciarlo.")
            close_radar_browser()
        except Exception as error:  # noqa: BLE001
            print(f"No pude cerrar Chrome: {error}")
        finally:
            os._exit(exit_code)


watchdog = Watchdog()


def close_radar_browser() -> None:
    """Cierra solo el Chrome del radar; si queda abierto, bloquea el perfil para el siguiente arranque."""
    if os.name != "nt":
        return
    script = (
        "Get-CimInstance Win32_Process | Where-Object { "
        "($_.Name -eq 'node.exe' -and $_.ParentProcessId -eq [int]$env:RADAR_PID) -or "
        "($_.Name -in 'chrome.exe','chrome-headless-shell.exe' -and $_.CommandLine -and $_.CommandLine.Contains($env:RADAR_PROFILE)) "
        "} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
        env={**os.environ, "RADAR_PID": str(os.getpid()), "RADAR_PROFILE": str(PROFILE_DIR)},
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW,
        timeout=60,
    )


def blocked_title(title: str) -> bool:
    folded = fold(title)
    return any(term in folded for term in TITLE_BLACKLIST)


def rest_headers(service_key: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    watchdog.beat()  # toda petición a Supabase pasa por aquí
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


def fetch_existing(base_url: str, service_key: str) -> dict[str, dict[str, Any]]:
    response = requests.get(
        f"{base_url}/rest/v1/sealed_products",
        headers=rest_headers(service_key),
        params={
            "external_id": "like.AMZ-*",
            "select": "id,external_id,product_name,product_type,language,packs_count,best_price_mxn,in_stock,fulfillment_type,seller_badge,updated_at",
        },
        timeout=30,
    )
    response.raise_for_status()
    return {str(row["external_id"]): row for row in response.json() if row.get("external_id")}


def mark_out_of_stock(base_url: str, service_key: str, product_id: str) -> None:
    response = requests.patch(
        f"{base_url}/rest/v1/sealed_products",
        headers=rest_headers(service_key, {"Prefer": "return=minimal"}),
        params={"id": f"eq.{product_id}"},
        json={"in_stock": False},
        timeout=30,
    )
    if not response.ok:
        print(f"  no pude retirar {product_id} ({response.status_code}): {response.text[:180]}")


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


def notify_telegram(base_url: str, service_key: str, product_id: str, event: str) -> bool:
    response = requests.post(
        f"{base_url}/functions/v1/notify-sealed-telegram",
        headers=rest_headers(service_key),
        json={"id": product_id, "event": event},
        timeout=30,
    )
    if not response.ok:
        print(f"  telegram falló ({response.status_code}): {response.text[:180]}")
        return False
    body = response.json() if response.content else {}
    return bool(isinstance(body, dict) and body.get("sent") is True)


def search_result_cards(page: Any) -> list[Any]:
    return page.query_selector_all('div[data-component-type="s-search-result"][data-asin]')


def page_needs_continue(page: Any) -> bool:
    try:
        text = fold(page.inner_text("body")[:2000])
    except Exception:
        return False
    return "continuar a compras" in text or "continue shopping" in text


def page_has_captcha(page: Any) -> bool:
    if search_result_cards(page):
        return False
    try:
        text = fold(page.inner_text("body")[:4000])
    except Exception:
        text = ""
    html = fold(page.content()[:8000])
    blob = f"{text} {html}"
    return any(marker in blob for marker in CAPTCHA_MARKERS) or page_needs_continue(page)


def open_search(page: Any, url: str) -> None:
    watchdog.beat()
    page.goto(url, wait_until="domcontentloaded", timeout=45000)
    page.wait_for_timeout(1500)
    if search_result_cards(page) or not page_needs_continue(page):
        return
    button = page.get_by_role("button", name="Continuar a Compras")
    if button.count() > 0:
        button.first.click()
        page.wait_for_timeout(2000)
    page.goto(url, wait_until="domcontentloaded", timeout=45000)
    page.wait_for_timeout(1500)


def launch_radar_context(playwright: Any) -> Any:
    PROFILE_DIR.mkdir(exist_ok=True)
    options = {
        "user_data_dir": str(PROFILE_DIR),
        "headless": True,
        "locale": "es-MX",
        "timezone_id": "America/Mexico_City",
        "user_agent": WINDOWS_CHROME_UA,
        "viewport": {"width": 1366, "height": 900},
    }
    try:
        return playwright.chromium.launch_persistent_context(channel="chrome", **options)
    except Exception:
        return playwright.chromium.launch_persistent_context(**options)


def card_is_trusted(card: Any, card_text: str) -> bool:
    """Prime o logística de Amazon. `card_text` llega sin acentos y en minúsculas."""
    if card.query_selector('i.a-icon-prime, .s-prime, [aria-label*="Prime"]'):
        return True
    return bool(re.search(r"(enviados?|vendidos?)( y (enviados?|vendidos?))? por amazon|amazon mexico", card_text))


def seller_from_page(page: Any) -> tuple[bool | None, str]:
    """Lee quién envía en la página del producto. None = no se pudo saber."""
    seen: list[str] = []
    for selector in SHIPPER_SELECTORS:
        element = page.query_selector(selector)
        text = " ".join(fold(element.text_content() or "").split()) if element else ""
        if not text:
            continue
        seen.append(text[:300])
        if selector == "#fulfillerInfoFeature_feature_div":
            return "amazon" in text, text[:300]
        match = re.search(r"(?:enviado por|remitente)[\s:/]*(?:vendedor[\s:]*)?(.{0,60})", text)
        if match:
            return "amazon" in match.group(1), text[:300]
    return None, " | ".join(seen)


class SellerChecker:
    """Confirma el envío por Amazon con pocas visitas: caché de 24 h y tope por ciclo."""

    def __init__(self, page: Any) -> None:
        self.page = page
        self.checks = 0
        self.stopped = False
        self.log: list[dict[str, Any]] = []
        try:
            data = json.loads(SELLER_CACHE_FILE.read_text(encoding="utf-8"))
            self.cache: dict[str, Any] = data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            self.cache = {}

    def check(self, asin: str, price: float) -> bool | None:
        hit = self.cache.get(asin)
        if hit and hit.get("price") == price and time.time() - hit.get("at", 0) < SELLER_CACHE_HOURS * 3600:
            return hit.get("trusted")
        if self.stopped or self.checks >= MAX_SELLER_CHECKS:
            return None
        if not self.open_product(asin):
            return None
        trusted, text = seller_from_page(self.page)
        self.log.append({"asin": asin, "trusted": trusted, "seller_text": text})
        if trusted is not None:
            self.cache[asin] = {"price": price, "trusted": trusted, "at": time.time()}
        return trusted

    def open_product(self, asin: str) -> bool:
        watchdog.beat()
        self.checks += 1
        time.sleep(random.uniform(3.0, 5.0))
        try:
            self.page.goto(f"https://www.amazon.com.mx/dp/{asin}", wait_until="domcontentloaded", timeout=45000)
            self.page.wait_for_timeout(1200)
            if page_has_captcha(self.page):
                print("  CAPTCHA en página de producto. No reviso más productos en este ciclo.")
                self.stopped = True
                return False
        except Exception as error:  # noqa: BLE001
            print(f"  no pude revisar {asin}: {str(error)[:120]}")
            return False
        return True

    def sold_out(self, asin: str) -> bool:
        """Confirma en la página si algo que ya no salió en la búsqueda se agotó."""
        if self.stopped or self.checks >= MAX_SELLER_CHECKS or not self.open_product(asin):
            return False
        element = self.page.query_selector("#availability, #outOfStock")
        text = " ".join(fold(element.text_content() or "").split()) if element else ""
        gone = bool(SOLD_OUT_PATTERN.search(text)) or "no disponible" in text
        self.log.append({"asin": asin, "sold_out": gone, "availability_text": text[:200]})
        return gone

    def save(self) -> None:
        limit = time.time() - SELLER_CACHE_HOURS * 3600
        fresh = {asin: hit for asin, hit in self.cache.items() if hit.get("at", 0) > limit}
        SELLER_CACHE_FILE.parent.mkdir(exist_ok=True)
        SELLER_CACHE_FILE.write_text(json.dumps(fresh, indent=1), encoding="utf-8")


def debug_card(card: Any) -> dict[str, Any]:
    """Lo que la tarjeta muestra, para ajustar la detección de Prime sin adivinar."""
    return {
        "asin": card.get_attribute("data-asin"),
        "text": card.inner_text(),
        "aria": card.eval_on_selector_all("[aria-label]", "els => els.map(e => e.getAttribute('aria-label'))"),
        "icons": card.eval_on_selector_all("i", "els => els.map(e => e.className)"),
    }


def extract_results(page: Any, affiliate_tag: str) -> list[dict[str, Any]]:
    cards = search_result_cards(page)
    items: list[dict[str, Any]] = []
    for card in cards:
        if len(items) >= 48:
            break
        asin = (card.get_attribute("data-asin") or "").strip()
        if not asin:
            continue
        card_text = fold(card.inner_text())
        if "patrocinado" in card_text or "sponsored" in card_text:
            continue
        title_el = card.query_selector("h2 span") or card.query_selector("h2")
        title = (title_el.inner_text() if title_el else "").strip()
        price_el = card.query_selector("span.a-price span.a-offscreen")
        price = parse_price(price_el.inner_text() if price_el else "")
        image_el = card.query_selector("img.s-image")
        image = (image_el.get_attribute("src") if image_el else "") or ""
        trusted = card_is_trusted(card, card_text)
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
                "release_date": release_date(card_text),
                "sold_out": bool(SOLD_OUT_PATTERN.search(card_text)),
            }
        )
    return items


def watch_ceiling(watch: dict[str, Any]) -> float:
    return as_money(watch.get("max_price_per_pack_mxn")) or DEFAULT_MAX_PER_PACK


def over_ceiling(row: dict[str, Any], ceiling: float) -> bool:
    price = as_money(row.get("best_price_mxn"))
    packs = row.get("packs_count")
    return price is not None and isinstance(packs, int) and packs > 0 and price / packs > ceiling


def evaluate_item(watch: dict[str, Any], item: dict[str, Any]) -> tuple[str, dict[str, Any] | None]:
    """Filtra un resultado. `reject` = no válido, agotado o fuera de rango; `skip` = sin datos para decidir."""
    title = str(item.get("title") or "").strip()
    price = item.get("price")
    asin = str(item.get("asin") or "").strip()
    if not title or not asin:
        return "skip", None
    if item.get("sold_out") or blocked_title(title) or is_single_pack(title):
        return "reject", None
    if not isinstance(price, (int, float)):
        return "skip", None

    # Idioma, tipo y expansión salen del título original: la limpieza borra pistas como "JCC".
    language = detect_language(title, str(watch.get("language") or "ES-LATAM"))
    inferred = infer_sealed_meta(title, language)
    packs = inferred.get("packsCount")
    if not isinstance(packs, int) or packs <= 0:
        return "skip", None

    min_pack = as_money(watch.get("min_price_per_pack_mxn")) or DEFAULT_MIN_PER_PACK
    per_pack = float(price) / packs
    if per_pack < min_pack or per_pack > watch_ceiling(watch):
        # Si ya estaba guardado, su precio anterior dejó de existir: se retira.
        return "reject", None

    return "ok", {
        "asin": asin,
        "price": float(price),
        "name": clean_amazon_title(title)[:180],
        "set_name": infer_set_name(title, language),
        "type": inferred.get("productType") or "Collection",
        "language": language,
        "packs": packs,
        "url": item.get("url"),
        "image": item.get("image") or None,
        "trusted": True if item.get("trusted") else None,
        "release_date": item.get("release_date"),
        "require_trusted": watch.get("require_trusted_fulfillment") is True,
        "hot": watch.get("priority") == "hot",
    }


def same_product_keys(name: str, product_type: str, language: str, packs: Any) -> set[tuple[Any, ...]]:
    """Claves con las que dos publicaciones se consideran el mismo producto."""
    # Lo guardado antes puede traer el título sin acomodar: se compara ya limpio.
    title = " ".join(word for word in words(clean_amazon_title(name)).split() if word not in {"pokemon", "tcg", "jcc", "de", "en"})
    keys: set[tuple[Any, ...]] = {("title", title, language)}
    sets = find_sets(name)
    # Latas, colecciones y UPC tienen varios modelos por expansión: ahí solo cuenta el título.
    if len(sets) == 1 and "+" not in name and product_type in {"ETB", "Booster Box", "Booster Bundle", "Blister"}:
        keys.add(("set", sets[0][1], product_type, language, packs))
    return keys


def read_state() -> dict[str, Any]:
    try:
        data = json.loads(RADAR_STATE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(state: dict[str, Any]) -> None:
    RADAR_STATE_FILE.parent.mkdir(exist_ok=True)
    RADAR_STATE_FILE.write_text(json.dumps(state, indent=1), encoding="utf-8")


def store_candidates(
    base_url: str,
    service_key: str,
    candidates: dict[str, dict[str, Any]],
    rejected: set[str],
    sellers: SellerChecker,
    ceiling: float,
) -> dict[str, int]:
    """Decide vendedor, duplicados y alertas con el escaneo completo a la vista."""
    totals = {"saved": 0, "alerted": 0, "duplicates": 0, "removed": 0, "errors": 0}
    existing = fetch_existing(base_url, service_key)
    state = read_state()
    pending: dict[str, str] = dict(state.get("pending") or {})
    now = time.time()
    blind = now - float(state.get("last_scan") or 0) > BLIND_GAP_HOURS * 3600
    muted = 0

    for item in candidates.values():
        row = existing.get(f"AMZ-{item['asin']}")
        item["row"] = row
        if row is None:
            pending[item["asin"]] = "new"
        elif not row.get("in_stock"):
            if blind:
                muted += 1
            else:
                pending.setdefault(item["asin"], "restock")
                item["restocked"] = True

    # Las revisiones por ciclo son limitadas: primero lo que podría generar una alerta.
    for item in sorted(candidates.values(), key=lambda entry: entry["asin"] not in pending):
        checked = item["trusted"] if item["trusted"] is not None else sellers.check(item["asin"], item["price"])
        item["confirmed"] = checked is not None
        if checked is None and item["row"]:
            # Sin revisión nueva se conserva lo último que se supo del vendedor.
            if item["row"].get("fulfillment_type") == "amazon_mx":
                checked = True
            elif item["row"].get("seller_badge") == "Amazon Tercero":
                checked = False
        item["trusted"] = checked

    amazon_keys: set[tuple[Any, ...]] = set()
    for item in candidates.values():
        if item["trusted"]:
            amazon_keys |= same_product_keys(item["name"], item["type"], item["language"], item["packs"])
    for external_id, row in existing.items():
        if external_id[4:] in candidates or external_id[4:] in rejected:
            continue
        if row.get("in_stock") and row.get("fulfillment_type") == "amazon_mx":
            name = str(row.get("product_name") or "")
            language = detect_language(name, str(row.get("language") or "ES-LATAM"))
            amazon_keys |= same_product_keys(name, str(row.get("product_type") or ""), language, row.get("packs_count"))

    for asin, item in candidates.items():
        row = item["row"]
        if item["require_trusted"] and not item["trusted"]:
            continue
        if not item["trusted"] and amazon_keys & same_product_keys(item["name"], item["type"], item["language"], item["packs"]):
            totals["duplicates"] += 1
            pending.pop(asin, None)
            if row and row.get("in_stock"):
                mark_out_of_stock(base_url, service_key, str(row["id"]))
            continue

        trusted = item["trusted"]
        product_id = upsert_product(
            base_url,
            service_key,
            {
                "external_id": f"AMZ-{asin}",
                "product_name": item["name"],
                # La columna no acepta null: vacío significa "expansión sin identificar".
                "set_name": item["set_name"] or "",
                "product_type": item["type"],
                "language": item["language"],
                "packs_count": item["packs"],
                "best_price_mxn": item["price"],
                "store_name": "Amazon MX",
                "affiliate_url": item["url"],
                "image_url": item["image"],
                "seller_badge": "Amazon MX" if trusted else "Amazon Tercero" if trusted is False else None,
                "fulfillment_type": "amazon_mx" if trusted else "third_party",
                "country_code": "MX",
                "priority": "hot" if item["hot"] else "normal",
                "in_stock": True,
                "release_date": item["release_date"],
                **({"restocked_at": datetime.now(timezone.utc).isoformat()} if item.get("restocked") else {}),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        if not product_id:
            totals["errors"] += 1
            continue
        totals["saved"] += 1

        event = pending.get(asin)
        if not event or not item["confirmed"]:
            continue  # Sin confirmar, la alerta espera a la siguiente revisión.
        if not trusted:
            pending.pop(asin, None)
        elif notify_telegram(base_url, service_key, product_id, event):
            totals["alerted"] += 1
            pending.pop(asin, None)

    # El techo también vale para lo ya guardado que hoy no salió en ninguna búsqueda.
    rejected = rejected | {external_id[4:] for external_id, row in existing.items() if over_ceiling(row, ceiling)}
    for asin in rejected - set(candidates):
        pending.pop(asin, None)
        row = existing.get(f"AMZ-{asin}")
        if row and row.get("in_stock"):
            mark_out_of_stock(base_url, service_key, str(row["id"]))
            totals["removed"] += 1

    # Lo que dejó de salir en la búsqueda: se confirma en su página, primero lo más viejo.
    unseen = [
        row
        for external_id, row in existing.items()
        if row.get("in_stock") and external_id[4:] not in candidates and external_id[4:] not in rejected
    ]
    for row in sorted(unseen, key=lambda entry: str(entry.get("updated_at") or "")):
        if sellers.sold_out(str(row["external_id"])[4:]):
            mark_out_of_stock(base_url, service_key, str(row["id"]))
            totals["removed"] += 1

    if muted:
        print(f"{muted} reaparecieron tras más de {BLIND_GAP_HOURS} h sin escanear: no cuentan como resurtido.")
    save_state({"last_scan": now, "pending": pending})
    return totals


def scan_once(debug: bool = False) -> None:
    base_url = env_required("SUPABASE_URL")
    service_key = env_required("SUPABASE_SERVICE_ROLE_KEY")
    affiliate_tag = (os.getenv("AMAZON_AFFILIATE_TAG") or "").strip()
    watches = fetch_watch_queries(base_url, service_key)
    print(f"{datetime.now().isoformat(timespec='seconds')} · {len(watches)} búsquedas Amazon/Todas")
    if not watches:
        return

    debug_cards: list[dict[str, Any]] = []
    candidates: dict[str, dict[str, Any]] = {}
    rejected: set[str] = set()
    scanned = 0
    with sync_playwright() as playwright:
        context = launch_radar_context(playwright)
        page = context.pages[0] if context.pages else context.new_page()
        sellers = SellerChecker(context.new_page())
        try:
            for index, watch in enumerate(watches):
                query = str(watch.get("query") or "").strip()
                if not query:
                    continue
                if index > 0:
                    time.sleep(random.uniform(3.0, 5.0))
                print(f"Buscando: {query}")
                try:
                    items: list[dict[str, Any]] = []
                    seen: set[str] = set()
                    captcha = False
                    for page_number in (1, 2):
                        if page_number > 1:
                            time.sleep(random.uniform(3.0, 5.0))
                        url = f"https://www.amazon.com.mx/s?k={quote(query)}&page={page_number}"
                        open_search(page, url)
                        if page_has_captcha(page):
                            cooldown = random.uniform(90, 150)
                            print(f"  CAPTCHA detectado. Enfriamiento de {int(cooldown)} s.")
                            time.sleep(cooldown)
                            captcha = True
                            break
                        if debug:
                            debug_cards.extend(debug_card(card) for card in search_result_cards(page)[:12])
                        for item in extract_results(page, affiliate_tag):
                            asin = str(item.get("asin") or "")
                            if not asin or asin in seen:
                                continue
                            seen.add(asin)
                            items.append(item)
                    if captcha:
                        continue
                    scanned += 1
                    valid = 0
                    for item in items:
                        status, candidate = evaluate_item(watch, item)
                        if candidate:
                            valid += 1
                            candidates.setdefault(candidate["asin"], candidate)
                        elif status == "reject":
                            rejected.add(str(item["asin"]))
                    print(f"  {len(items)} resultados · {valid} en rango · {len(items) - valid} omitidos")
                except PlaywrightTimeout:
                    print(f"  timeout en {query}")
                except Exception as error:  # noqa: BLE001
                    print(f"  error en {query}: {error}")
            if scanned:
                totals = store_candidates(base_url, service_key, candidates, rejected, sellers, max(map(watch_ceiling, watches)))
                print(
                    f"Guardados: {totals['saved']} · alertas: {totals['alerted']} · "
                    f"duplicados de terceros: {totals['duplicates']} · retirados: {totals['removed']} · errores: {totals['errors']}"
                )
        finally:
            context.close()
            sellers.save()
            confirmed = sum(1 for hit in sellers.cache.values() if hit.get("trusted"))
            print(f"Vendedores: {sellers.checks} revisados ahora · {confirmed} con envío de Amazon en caché")
            if debug:
                DEBUG_FILE.parent.mkdir(exist_ok=True)
                DEBUG_FILE.write_text(json.dumps({"sellers": sellers.log, "cards": debug_cards}, ensure_ascii=False, indent=2), encoding="utf-8")
                print(f"Diagnóstico: {DEBUG_FILE}")


class LogStream(io.TextIOBase):
    """Manda cada línea de `print` y de los errores al log, con fecha."""

    def __init__(self, logger: logging.Logger) -> None:
        self.logger = logger
        self.partial = ""

    def writable(self) -> bool:
        return True

    def write(self, text: str) -> int:
        *lines, self.partial = (self.partial + text).split("\n")
        for line in lines:
            if line.strip():
                self.logger.info(line.rstrip())
        return len(text)


def log_to_file(path: Path) -> None:
    """Sin ventana no hay consola: la salida va a un archivo que rota al llegar a 1 MB."""
    path.parent.mkdir(parents=True, exist_ok=True)
    handler = RotatingFileHandler(path, maxBytes=LOG_MAX_BYTES, backupCount=LOG_BACKUPS, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(message)s", "%Y-%m-%d %H:%M:%S"))
    logger = logging.getLogger("amazon_radar")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    logger.addHandler(handler)
    sys.stdout = sys.stderr = LogStream(logger)


def main() -> None:
    parser = argparse.ArgumentParser(description="Radar local de Amazon MX")
    parser.add_argument("--once", action="store_true", help="Corre un solo ciclo y termina")
    parser.add_argument("--debug", action="store_true", help="Guarda logs/amazon_debug.json con tarjetas de muestra")
    parser.add_argument("--log-file", type=Path, help="Escribe la salida en este archivo en lugar de la consola")
    args = parser.parse_args()
    if args.log_file:
        log_to_file(args.log_file)
    interval = int(os.getenv("RADAR_INTERVAL_SECONDS") or "300")
    if interval < 30:
        interval = 30
    # Con --once no se reinicia: sale con error.
    watchdog.start(max(STALL_SECONDS, interval + 600), 1 if args.once else EXIT_STALLED)

    while True:
        watchdog.beat()
        try:
            scan_once(debug=args.debug)
        except Exception as error:  # noqa: BLE001
            print(f"Ciclo falló: {error}")
        if args.once:
            break
        wait = interval + random.uniform(0, 25)
        watchdog.beat()
        print(f"Siguiente ciclo en {int(wait)} s")
        time.sleep(wait)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Radar detenido.")
        sys.exit(0)
