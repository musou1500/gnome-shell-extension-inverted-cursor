# Inverted Cursor

English | [日本語](README.ja.md)

A GNOME Shell extension that renders the mouse cursor in the inverted color of the background and temporarily enlarges it when shaken rapidly.

![Demo of Inverted Cursor showing dynamic color inversion across light, dark, and mid-gray backgrounds, plus shake-to-enlarge](assets/demo.gif)

## Features

- **Background-Inverting Cursor**
  - Tracks the current cursor shape (arrow, I-beam, hand, etc.) and position via `Meta.CursorTracker`, rendering real-time color inversion using `Cogl.Pipeline` inverted blending (`1 - DST_COLOR`) and a fragment shader.
  - Includes an option to preserve a dark outer outline so the cursor remains visible over mid-gray backgrounds.
  - Supports both dark cursor themes (`Yaru`, `Adwaita`, `DMZ-Black`, etc.) and light cursor themes (`DMZ-White`, etc.).
- **Shake to Enlarge**
  - Smoothly enlarges the cursor around its hotspot when you rapidly shake the mouse back and forth.
  - Detects back-and-forth shaking only, avoiding false triggers during fast straight movements.
- **Preferences**
  - Toggle color inversion, dark outline, and shake-to-enlarge, and adjust enlargement scale, shake distance threshold, and hold duration.

## Requirements

- GNOME Shell 49 / 50 / 51 (Wayland session)

## Installation

### Install from Releases

Download `inverted-cursor@musou1500.github.io.shell-extension.zip` from [Releases](https://github.com/musou1500/gnome-shell-extension-inverted-cursor/releases) and install it:

```sh
gnome-extensions install inverted-cursor@musou1500.github.io.shell-extension.zip
```

### Build and Install from Source

```sh
make install
```

### Enable the Extension

In a Wayland session, newly installed extensions are not picked up immediately. Log out and log back in once, then enable the extension:

```sh
gnome-extensions enable inverted-cursor@musou1500.github.io
```

Open the preferences window with the following command or from the Extensions app:

```sh
gnome-extensions prefs inverted-cursor@musou1500.github.io
```

## Notes

- Because the cursor is rendered via the compositor rather than the hardware cursor plane, there may be a slight latency of up to about 1 frame.
- On the lock screen and login screen (GDM), GNOME Shell disables extensions by design and displays the standard cursor.

## Creating a Release

Pushing a tag starting with `v` triggers GitHub Actions to build the zip archive and publish a release:

```sh
git tag v1
git push origin v1
```

## License

GPL-2.0-or-later
