# Featured recipe photography — Video 01

**Demo org:** Harbour & Flame Catering (`e42eacdd-9c21-4611-b8cd-607af7a20b42`)  
**Data source:** Live recipe records + seeded ingredient lists (`featured-recipes.json`)

## Creative direction

Premium hospitality photography: soft side light, neutral tabletop, three-quarter hero angle, shallow depth of field. Plates must match **actual recipe ingredients and accompaniments** in `featured-recipes.json` — inspiration links from ChatGPT sessions are reference only; **no unlicensed stock**.

## Image upload in the product

The `recipes` table has **no image URL / upload field** today. Professional masters are delivered to the marketing package first:

1. Export finished photographs per filename below.
2. Place files in `marketing/video-01/recipe-images/originals/`.
3. Optionally attach to HeyGen or the editor timeline as cutaway stills (not in-app recipe thumbnails until a future product feature ships).

Enterprise invoice upload (`/enterprise/invoices/receive/upload`) is unrelated — do not use for recipe photos.

## Delivery checklist (per dish)

| Recipe | ID | Expected filename | Formats | Min size |
|--------|----|-------------------|---------|----------|
| Angus Ribeye with Red Wine Jus | `73cb1c71-7b84-40d9-820e-3e679f606d5c` | `angus-ribeye-with-red-wine-jus.jpg` | jpg/png/webp | 1920×1080 (3840×2160 master) |
| Seared Scallops with Cauliflower Purée | `ecff88a3-d6b4-41bb-a959-f6b32053edc8` | `seared-scallops-with-cauliflower-puree.jpg` | jpg/png/webp | same |
| Crispy Skin Salmon | `624591bd-131d-48bf-aadd-52707d5f3aff` | `crispy-skin-salmon.jpg` | jpg/png/webp | same |
| Slow-Braised Lamb Shoulder | `ba939868-b4ec-4784-9bb6-81dab80c62da` | `slow-braised-lamb-shoulder.jpg` | jpg/png/webp | same |
| Wild Mushroom Risotto | `dc67f626-ed01-457a-9f73-26f7ea6e6249` | `wild-mushroom-risotto.jpg` | jpg/png/webp | same |
| Roasted Pumpkin and Quinoa Bowl | `efd471b3-133a-43ad-a422-fd7d4e33454e` | `roasted-pumpkin-and-quinoa-bowl.jpg` | jpg/png/webp | same |
| Dark Chocolate Fondant | `fecdb904-01de-459c-842b-3cc1ecc8e031` | `dark-chocolate-fondant.jpg` | jpg/png/webp | same |
| Vanilla Bean Panna Cotta | `2286693a-b201-4e18-afde-a3d76a47aadb` | `vanilla-bean-panna-cotta.jpg` | jpg/png/webp | same |

Full ingredient breakdowns and plating notes: `featured-recipes.json`.

## Procedure after shoot

1. QC against recipe ingredients (no wrong protein/garnish).
2. Copy into `marketing/video-01/recipe-images/originals/`.
3. Update `reports/video-01-final-preproduction-report.md` — mark each row **delivered**.
4. Re-run `node server/scripts/marketing/finalize-video-01-preproduction.mjs` if originals should appear in the production ZIP.