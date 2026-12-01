import sys
import zipfile
from openpyxl import load_workbook

path = sys.argv[1]
with zipfile.ZipFile(path) as archive:
    assert archive.testzip() is None, "CRC mismatch"
book = load_workbook(path, data_only=False)
sheet = book["Anotaciones"]
assert (sheet.max_row, sheet.max_column) == (3, 26)
assert sheet.freeze_panes == "A2"
assert sheet.auto_filter.ref == "A1:Z3"
rows = list(sheet.iter_rows(min_row=2))
quote = next(row for row in rows if row[5].value == "Cita textual")
reflection = next(row for row in rows if row[5].value == "Nota personal")
assert quote[7].value == "=SUM(1,2)\n<texto> & filosofía"
assert quote[7].data_type == "s"
assert "García, 2026, p. 45" in quote[13].value
assert reflection[1].value == "Lectura retirada"
assert not reflection[13].value
assert all(cell.data_type != "f" for row in rows for cell in row)
print("Independent XLSX reader: 26 columns, text, filters, frozen header, CRC and no formulas OK")
