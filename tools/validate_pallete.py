import difflib
from pathlib import Path

def main():
    ori_palette = Path(
        '~/storage/shared/download/Odoo_themes/material_expressive_backend_theme-20.0.1.2.0/material_expressive_backend_theme/static/src/scss/palette.scss'
    ).expanduser().resolve()
    assert ori_palette.exists()
    new_palette = Path(
        __file__
    ).with_name('_md_palette.scss')
    assert new_palette.exists()

    ori_lines = ori_palette.read_text(encoding='utf-8').splitlines(keepends=True)
    new_lines = new_palette.read_text(encoding='utf-8').splitlines(keepends=True)

    diff = ''.join(
        difflib.unified_diff(
            ori_lines,
            new_lines,
            fromfile='palette.scss (expected)',
            tofile='_md_palette.scss (actual)',
        )
    )
    assert not diff, f'Palettes do not match:\n{diff}'

if __name__ == '__main__':
    main()
