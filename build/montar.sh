#!/bin/bash
# Gera os dois instaladores. Precisa de Linux com node, nsis e dpkg-deb, e do zip do Electron para Windows na pasta dl.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version"); D=dist
rm -rf $D/win-unpacked $D/linux-unpacked $D/deb
npx electron-builder --win dir --x64 -c.electronDist=dl
npx electron-builder --linux dir --x64 -c.electronDist=node_modules/electron/dist
rm -f $D/*-unpacked/resources/default_app.asar
makensis -V2 build/instalador.nsi
R=$D/deb
mkdir -p $R/DEBIAN $R/opt $R/usr/bin $R/usr/share/applications
cp -r $D/linux-unpacked $R/opt/minha-tv-box
chmod 4755 $R/opt/minha-tv-box/chrome-sandbox
for t in 64 128 256 512; do
  mkdir -p $R/usr/share/icons/hicolor/${t}x$t/apps
  python3 -c "from PIL import Image;Image.open('build/icon.png').resize(($t,$t),Image.LANCZOS).save('$R/usr/share/icons/hicolor/${t}x$t/apps/minha-tv-box.png')"
done
# XWayland: no Wayland puro um app não consegue voltar sozinho para a frente.
printf '#!/bin/sh\nexec /opt/minha-tv-box/minha-tv-box --ozone-platform=x11 "$@"\n' > $R/usr/bin/minha-tv-box
chmod 755 $R/usr/bin/minha-tv-box
cat > $R/usr/share/applications/minha-tv-box.desktop <<'F'
[Desktop Entry]
Type=Application
Name=My TvBox
Comment=Launcher no estilo TV Box
Exec=/usr/bin/minha-tv-box
Icon=minha-tv-box
Categories=AudioVideo;
StartupWMClass=minha-tv-box
F
cat > $R/DEBIAN/control <<F
Package: minha-tv-box
Version: $V
Architecture: amd64
Maintainer: Guilherme
Installed-Size: $(du -sk $R/opt | cut -f1)
Depends: libglib2.0-bin, xdg-utils, libgtk-3-0 | libgtk-3-0t64, libnss3, libnotify4, libxss1, libxtst6, libatspi2.0-0 | libatspi2.0-0t64, libsecret-1-0, libgbm1, libasound2 | libasound2t64
Recommends: pulseaudio-utils | wireplumber
Section: video
Priority: optional
Description: Launcher no estilo TV Box
 Abre programas e sites em tela cheia, com controle por teclado, joystick, controle de TV e celular.
F
cat > $R/DEBIAN/postinst <<'F'
#!/bin/sh
set -e
# Versões antigas criavam um teclado virtual; esta não usa mais, então devolve a permissão padrão.
udevadm control --reload-rules 2>/dev/null || true
udevadm trigger --name-match=uinput 2>/dev/null || udevadm trigger --subsystem-match=misc 2>/dev/null || true
update-desktop-database -q 2>/dev/null || true
gtk-update-icon-cache -q /usr/share/icons/hicolor 2>/dev/null || true
exit 0
F
chmod 755 $R/DEBIAN/postinst
find $R -type d -exec chmod 755 {} +
dpkg-deb --root-owner-group -Zxz --build $R "$D/Minha-TV-Box-Linux.deb"
rm -rf $R
