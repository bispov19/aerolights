#!/usr/bin/env bash
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Gera dist/aerolights@bispov19.shell-extension.zip.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p dist
gnome-extensions pack --force --extra-source=lib --extra-source=prefs --extra-source=icons \
    --extra-source=LICENSE --extra-source=prefs.css --out-dir=dist .
