# -*- coding: utf-8 -*-
"""Captura o visual do gerador para o loop de gauntlet, no padrao Trello.

Salva board e formulario em 1366x768 e 1920x1080.
Uso: python scripts\capturar-gauntlet.py [sufixo]
"""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
PREVIEW = (RAIZ / "dist" / "preview.html").as_uri()
SAIDA = RAIZ / "docs" / "visual-references"

VIEWPORTS = [(1366, 768), (1920, 1080)]


def main() -> int:
    sufixo = sys.argv[1] if len(sys.argv) > 1 else ""
    SAIDA.mkdir(parents=True, exist_ok=True)
    arquivos = []
    with sync_playwright() as p:
        navegador = p.chromium.launch()
        for largura, altura in VIEWPORTS:
            pagina = navegador.new_page(viewport={"width": largura, "height": altura})
            pagina.goto(PREVIEW)
            pagina.wait_for_timeout(700)
            destino = SAIDA / f"board-{largura}x{altura}{sufixo}.png"
            pagina.screenshot(path=str(destino))
            arquivos.append(destino.name)

            pagina.click("#novo-acordo")
            pagina.wait_for_timeout(500)
            destino_form = SAIDA / f"formulario-{largura}x{altura}{sufixo}.png"
            pagina.screenshot(path=str(destino_form))
            arquivos.append(destino_form.name)
            pagina.close()
        navegador.close()
    for nome in arquivos:
        print(f"  -> {nome}")
    print(f"capturas: {len(arquivos)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
