#!/bin/sh
set -eu
command -v node >/dev/null || { echo '请先安装 Node.js 24 或更新版本'; exit 1; }
node -e 'if(Number(process.versions.node.split(".")[0])<24)process.exit(1)' || { echo '需要 Node.js 24 或更新版本'; exit 1; }
command -v npm >/dev/null || { echo '需要 npm'; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT HUP INT TERM
version='__LINGXI_VERSION__'
curl -fsSL "https://lingxi.ceeyuiooi.com/downloads/$version/collector.tar.gz" -o "$work/collector.tar.gz"
curl -fsSL "https://lingxi.ceeyuiooi.com/downloads/$version/collector.sha256" -o "$work/collector.sha256"
(cd "$work"; if command -v sha256sum >/dev/null; then sha256sum -c collector.sha256; else shasum -a 256 -c collector.sha256; fi)
mkdir "$work/app"
tar -xzf "$work/collector.tar.gz" -C "$work/app"
package_version=$(node -p 'require(process.argv[1]).version' "$work/app/package.json")
[ "$package_version" = "$version" ] || { echo '安装包版本不一致'; exit 1; }
target="$HOME/.local/share/lingxi-collector/$version"
if [ -e "$target" ]; then echo "此版本已存在：$target；保留现有安装，请使用 ~/.local/bin/lingxi"; exit 0; fi
(cd "$work/app"; npm ci --omit=dev --ignore-scripts)
mkdir -p "$HOME/.local/share/lingxi-collector" "$HOME/.local/bin"
mv "$work/app" "$target"
printf '#!/bin/sh\nexec node "$HOME/.local/share/lingxi-collector/%s/collector.mjs" "$@"\n' "$version" > "$HOME/.local/bin/lingxi"
chmod 755 "$HOME/.local/bin/lingxi"
printf '安装完成。\n连接账号：~/.local/bin/lingxi connect\n开始采集：~/.local/bin/lingxi run\n资料保留于 ~/.lingxi/profile\n'
