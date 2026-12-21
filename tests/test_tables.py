from docnano.tables import extract_tables, tables_from_markdown


def test_markdown_tables_are_structured():
    text = """# Title

| A | B |
| --- | --- |
| 1 | 2 |
| 3 | 4 |
"""
    tables = tables_from_markdown(text)
    assert len(tables) == 1
    assert tables[0]["headers"] == ["A", "B"]
    assert tables[0]["rows"] == [["1", "2"], ["3", "4"]]
    assert tables[0]["col_count"] == 2


def test_extract_tables_falls_back_to_markdown():
    tables = extract_tables(None, "| Name |\n| --- |\n| DocNano |")
    assert tables[0]["rows"] == [["DocNano"]]
