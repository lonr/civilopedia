"""Compare a Civ V sprite cell with its exported portrait."""


def read_rgba(path):
    from PIL import Image

    with Image.open(path) as image:
        return image.convert('RGBA')


def matches_artwork(request, row):
    return all(row.get(field) == value for field, value in request.items())


def check_crop(sheet, portrait_path, sprite, key):
    x, y, cell, width, height = (sprite[name] for name in ('x', 'y', 'cell', 'width', 'height'))
    if (not all(type(value) is int for value in (x, y, cell, width, height))
            or sheet.size != (width, height) or cell <= 0
            or not (0 <= x <= width - cell and 0 <= y <= height - cell)):
        raise ValueError(f'Invalid V sprite geometry: {key}')
    portrait = read_rgba(portrait_path)
    crop = sheet.crop((x, y, x + cell, y + cell))
    if crop.size != portrait.size or crop.tobytes() != portrait.tobytes():
        raise ValueError(f'V sprite crop differs from recorded portrait: {key}')
