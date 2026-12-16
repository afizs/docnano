import argparse
import sys
from pathlib import Path

from docnano.core import DocNano, parse_paths, resolve_workers

_OUTPUT_SUFFIX = {"markdown": ".md", "json": ".json", "text": ".txt"}


def _write_folder_outputs(items: list[dict], output_dir: Path, output_format: str) -> None:
    suffix = _OUTPUT_SUFFIX[output_format]
    output_dir.mkdir(parents=True, exist_ok=True)
    for item in items:
        if item["text"] is None:
            continue
        target = output_dir / Path(item["relative_path"]).with_suffix(suffix)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(item["text"], encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(
        description="DocNano: Fast local document parsing with OCRia-nano-1.5"
    )
    parser.add_argument("file", help="Path to a PDF, image, document, or folder to parse")
    parser.add_argument(
        "-f",
        "--format",
        choices=["markdown", "json", "text"],
        default="markdown",
        help="Output format (default: markdown)",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=str,
        default=None,
        help="Output file path, or a directory when parsing a folder (prints to stdout if omitted)",
    )
    parser.add_argument(
        "--workers",
        default="auto",
        help="Files per micro-batch. 'auto' uses the CPU count. Use 1 to parse one file at a time (default: auto)",
    )

    args = parser.parse_args()
    source = Path(args.file).expanduser()

    try:
        workers = resolve_workers(args.workers)
        if source.is_dir():
            items = parse_paths(source, output_format=args.format, workers=workers)
            failed = [item for item in items if item["error"]]
            if args.output:
                output_dir = Path(args.output)
                _write_folder_outputs(items, output_dir, args.format)
                print(f"Parsed output saved to {output_dir}")
            else:
                for index, item in enumerate(items):
                    if index:
                        print()
                    print(f"===== {item['relative_path']} =====")
                    if item["error"]:
                        print(f"Error: {item['error']}")
                    else:
                        print(item["text"])
            for item in failed:
                print(f"Error: {item['relative_path']}: {item['error']}", file=sys.stderr)
            if not items:
                print(f"Error: No supported files found in {source}", file=sys.stderr)
                sys.exit(1)
            if failed:
                sys.exit(1)
            return

        nano = DocNano(output_format=args.format)
        result = nano.parse(args.file)
        content = result.text if hasattr(result, "text") else str(result)

        if args.output:
            Path(args.output).write_text(content, encoding="utf-8")
            print(f"Parsed output saved to {args.output}")
        else:
            print(content)
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
