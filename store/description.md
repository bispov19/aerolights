# AeroLights

**Author:** Vinícius de Souza Bispo

Traffic-light window buttons on top of every GNOME window, with per-app profiles, a soft shadow and a Genie effect.

## Description

AeroLights is a native GNOME Shell extension that draws close, minimize and maximize buttons on top of every window, including the ones that draw their own title bar and ignore GTK themes: VS Code, Discord, Brave, Firefox, GTK4/libadwaita apps and Flatpaks.

The buttons are children of the window itself, so they follow it while it moves, resizes, changes workspace and minimizes. They turn gray on unfocused windows, show their symbols when the pointer is over the group, and only react inside the buttons: dragging and clicking the rest of the title bar still belongs to the app.

The app's own controls are found by looking at its title bar and hidden behind a live copy of the bar's own background, so they never show through and never react. The buttons sit in the space they leave, centered on the bar, with the same size and spacing in every app and at any screen scale. GTK apps draw the same buttons themselves, through CSS.

A soft shadow, stronger on the focused window, and an optional Genie minimize effect complete the look. The Genie is the one from Orla Dock, and the two never run at the same time. AeroLights works together with Orla Dock, Soft Corners and Blur my Shell.
