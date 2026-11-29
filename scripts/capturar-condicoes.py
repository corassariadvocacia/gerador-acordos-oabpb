# -*- coding: utf-8 -*-
"""Captura a secao de condicoes de pagamento, com entrada visivel."""
from __future__ import annotations

from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
PREVIEW = (RAIZ / "dist" / "preview.html").as_uri()
SAIDA = RAIZ / "docs" / "visual-references"


def main() -> int:
    SAIDA.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        navegador = p.chromium.launch()
        pagina = navegador.new_page(viewport={"width": 1366, "height": 768})
        pagina.goto(PREVIEW)
        pagina.wait_for_timeout(600)
        pagina.click("#novo-acordo")
        pagina.wait_for_timeout(400)
        pagina.eval_on_selector(
            "#linhas-condicao .cond", "el => el.classList.add('tem-entrada')"
        )
        pagina.eval_on_selector(
            "#linhas-condicao input.temEntrada", "el => { el.checked = true; }"
        )
        pagina.eval_on_selector(".form", "el => { el.scrollTop = el.scrollHeight; }")
        pagina.wait_for_timeout(500)
        destino = SAIDA / "condicoes-1366x768-v3.png"
        pagina.screenshot(path=str(destino))
        navegador.close()
    print(f"  -> {destino.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
