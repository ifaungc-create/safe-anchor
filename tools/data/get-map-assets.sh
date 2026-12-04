#!/bin/sh
# Downloads the map fonts (Noto Sans, SIL OFL) and icons (MIT, from tangrams/icons) used by the map style
# into app/assets/map, from Protomaps' basemaps-assets repository. Run from the repository root.
set -e
B=https://raw.githubusercontent.com/protomaps/basemaps-assets/main
D=app/assets/map
mkdir -p "$D/fonts" "$D/sprites"
for f in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic" "Noto Sans Devanagari Regular v1"; do
  mkdir -p "$D/fonts/$f"
  e=$(echo "$f" | sed 's/ /%20/g')
  for s in $(seq 0 256 12287) 65280; do
    r="$s-$((s+255))"
    curl -sf -o "$D/fonts/$f/$r.pbf" "$B/fonts/$e/$r.pbf"
  done
done
for n in light.json light.png light@2x.json light@2x.png; do curl -sf -o "$D/sprites/$n" "$B/sprites/v4/$n"; done
curl -sf -o "$D/fonts/OFL.txt" "$B/fonts/OFL.txt"
curl -sf -o "$D/sprites/LICENSE.md" https://raw.githubusercontent.com/tangrams/icons/master/LICENSE.md
echo "map assets downloaded to $D"
