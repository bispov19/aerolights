#!/usr/bin/env bash
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Instala o AeroLights para o seu usuário, com um link para esta pasta. Pode
# rodar quantas vezes quiser.
set -euo pipefail
UUID="aerolights@bispov19"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
LINK="$EXT_DIR/$UUID"

glib-compile-schemas --strict "$PROJECT_DIR/schemas"
mkdir -p "$EXT_DIR"
if [ -e "$LINK" ] && [ ! -L "$LINK" ]; then
    echo "ERRO: $LINK existe e não é um link simbólico. Remova-o manualmente." >&2
    exit 1
fi
ln -sfn "$PROJECT_DIR" "$LINK"
echo "==> Instalado em $LINK"
echo "    Na primeira vez, saia da sessão e entre de novo. Depois:"
echo "    gnome-extensions enable $UUID"
