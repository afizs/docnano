from docnano.insights import document_insights


def test_document_insights_counts_structure():
    text = """# Title

Intro paragraph with a [link](https://example.com).

## Section

| A | B |
| --- | --- |
| 1 | 2 |

- one
- two
"""
    insights = document_insights(text, pages=2)
    assert insights["pages"] == 2
    assert insights["headings"] == 2
    assert insights["tables"] == 1
    assert insights["lists"] >= 2
    assert insights["links"] == 1
    assert insights["words"] > 5
    assert insights["outline"][0]["title"] == "Title"
    assert insights["preview"]


def test_document_insights_empty():
    insights = document_insights("")
    assert insights["words"] == 0
    assert insights["preview"] == ""
