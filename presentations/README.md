# /presentations/

## Add a year

1. Export the flattened 16:9 slides as `<ID>-<NN>.jpg`, then convert them into `slides/` as WebP (keeps the repo small):

```bash
for f in NEWDECK-*.jpg; do cwebp -quiet -q 82 -m 6 "$f" -o "slides/${f%.jpg}.webp"; done
```

2. Add the talk to `talks` in `data.js`: `{"id":"NEWDECK","title":"…","date":"Mar 2026","event":"…","pages":[1,2,3]}`.
   The year tab comes from the last four characters of `date`. New years sort first.
3. Make thumbnails:

```bash
for f in slides/NEWDECK-*.webp; do cwebp -quiet -resize 480 0 -q 70 "$f" -o "thumbs/$(basename "$f")"; done
```

## Deep links

`#superdeck`, `#superdeck/5`, `#2025`, `#ETHF`, `#ETHF/12`. Old `#highlights` and `#start` links still work.

## Art

`art/manila.webp` and `art/paper.webp` are texture crops from the generated folder renders. The folder shapes, tabs and shadows are CSS, so they sit on white and grow with the number of years.
