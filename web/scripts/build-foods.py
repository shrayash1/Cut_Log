"""Builds src/assets/usda-foods.txt, the food table that ships with the app, from USDA's public FNDDS 2021-2023 spreadsheets.

Download the three "At A Glance" files (Nutrient Values, Foods and Beverages, Portions and Weights) from
https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/food-surveys-research-group/docs/fndds-download-databases/
save them as nutrients.xlsx and portions.xlsx in one folder, then: python3 scripts/build-foods.py <folder>
USDA data is in the public domain. Values are per 100 g, exactly as published.
"""
import sys
from pathlib import Path
import openpyxl

FIELDS = ['Energy (kcal)', 'Protein (g)', 'Carbohydrate (g)', 'Total Fat (g)', 'Fiber, total dietary (g)', 'Sugars, total (g)', 'Sodium (mg)',
          'Calcium (mg)', 'Iron (mg)', 'Potassium (mg)', 'Vitamin C (mg)', 'Vitamin D (D2 + D3) (mcg)', 'Vitamin B-12 (mcg)']


def rows(path):
    sheet = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    it = sheet.iter_rows(values_only=True)
    next(it)  # the title banner
    head = [' '.join(str(c).split()) for c in next(it)]
    return head, [r for r in it if r[0]]


def num(v):
    x = round(float(v), 2)
    return '' if x == 0 else (str(int(x)) if x == int(x) else str(x))


def main(folder):
    head, foods = rows(Path(folder) / 'nutrients.xlsx')
    at = [head.index(f) for f in FIELDS]
    phead, portions = rows(Path(folder) / 'portions.xlsx')
    code_at, text_at, grams_at = phead.index('Food code'), phead.index('Portion description'), phead.index('Portion weight (g)')
    usual = {}
    for p in portions:
        usual.setdefault(str(p[code_at]), []).append((str(p[text_at]), float(p[grams_at])))
    out = []
    for r in foods:
        code, name = str(r[0]), ' '.join(str(r[1]).split())
        listed = usual.get(code, [])
        # the amount USDA assumes when none is given, named by the first household measure of that weight
        grams = next((g for t, g in listed if t == 'Quantity not specified' and g > 0), next((g for _, g in listed if g > 0), 0))
        label = next((t for t, g in listed if g == grams and t != 'Quantity not specified'), '')
        out.append('\t'.join([code, name, *(num(r[i] or 0) for i in at), num(grams), label.replace('\t', ' ')]))
    target = Path(__file__).resolve().parent.parent / 'src' / 'assets' / 'usda-foods.txt'
    target.parent.mkdir(exist_ok=True)
    target.write_text('\n'.join(out) + '\n', encoding='utf-8')
    print(len(out), 'foods,', target.stat().st_size, 'bytes')


main(sys.argv[1])
