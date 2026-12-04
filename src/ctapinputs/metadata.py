"""Read workbook or SQLite MC tables for the Octave configuration adapter."""

import datetime
import json
import os
import sqlite3
from pathlib import Path


def read(path):
    if path.suffix.lower() == ".sqlite":
        with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
            db.row_factory = sqlite3.Row
            return {
                key: [
                    dict(row)
                    for row in db.execute(f"SELECT * FROM {table} ORDER BY {order}")
                ]
                for key, table, order in (
                    ("subject", "subject", "subject"),
                    ("measurement", "mc", "casename"),
                    ("blocks", "blocks", "casename"),
                    ("events", "events", "casename"),
                )
            }
    import openpyxl

    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        result = {}
        for name in ("subject", "measurement", "blocks", "events"):
            if name not in book:
                continue
            rows = book[name].values
            fields = [(i, key) for i, key in enumerate(next(rows)) if key]
            result[name] = [
                {key: row[i] for i, key in fields}
                for row in rows
                if any(row[i] is not None for i, key in fields)
            ]
        return result
    finally:
        book.close()


if __name__ == "__main__":
    print(
        json.dumps(
            read(Path(os.environ["CTAPI_METADATA_FILE"])),
            default=datetime.date.isoformat,
        )
    )
