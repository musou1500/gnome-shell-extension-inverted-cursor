# Inverted Cursor

[English](README.md) | 日本語

マウスカーソルを背景の反対色で描画し、マウスを素早く振るとカーソルを一時的に大きく表示する GNOME Shell 拡張機能です。

![背景の明暗・中間グレー上での反対色カーソル表示と、振って拡大する動作のデモ](assets/demo.gif)

## 機能

- **背景の反対色カーソル**
  - `Meta.CursorTracker` で現在のカーソル形状（矢印・I ビーム・手など）と座標を追従し、`Cogl.Pipeline` の反転ブレンド（`1 - DST_COLOR`）とフラグメントシェーダーでリアルタイムに反転描画します。
  - 中間グレーの背景でも同化しないよう、暗い縁取りを残すオプションを備えています。
  - ダーク系カーソルテーマ（`Yaru` / `Adwaita` / `DMZ-Black` など）とライト系カーソルテーマ（`DMZ-White` など）の両方に対応します。
- **振ってカーソルを拡大（Shake to Enlarge）**
  - マウスを素早く往復して振ると、ホットスポットを基準にカーソルを滑らかに拡大します。
  - 直線的な素早い移動では誤反応せず、往復動作だけを検出します。
- **設定画面（Preferences）**
  - 色反転の ON / OFF、縁取りの ON / OFF、振って拡大の ON / OFF・拡大倍率・検出感度・拡大維持時間を調整できます。

## 必要なもの

- GNOME Shell 49 / 50 / 51（Wayland セッション）

## インストール

### Releases からインストール

[Releases](https://github.com/musou1500/gnome-shell-extension-inverted-cursor/releases) から `inverted-cursor@musou1500.github.io.shell-extension.zip` をダウンロードしてインストールします。

```sh
gnome-extensions install inverted-cursor@musou1500.github.io.shell-extension.zip
```

### ソースからビルドしてインストール

```sh
make install
```

### 有効化

Wayland セッションでは新規インストール直後に反映されないため、一度ログアウトしてログインし直したあと、拡張機能を有効にします。

```sh
gnome-extensions enable inverted-cursor@musou1500.github.io
```

設定画面は次のコマンド、または「拡張機能（Extensions）」アプリから開けます。

```sh
gnome-extensions prefs inverted-cursor@musou1500.github.io
```

## 注意事項

- ハードウェアカーソルではなくコンポジタ経由で描画するため、最大 1 フレーム程度のごくわずかな遅延が生じる場合があります。
- ロック画面およびログイン画面（GDM）では GNOME Shell の仕様により拡張機能が無効となり、通常のカーソルが表示されます。

## リリースの作り方

`v` で始まるタグを push すると、GitHub Actions が zip を作成してリリースを公開します。

```sh
git tag v1
git push origin v1
```

## ライセンス

GPL-2.0-or-later
