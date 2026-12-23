import en from '../locales/en.json';
import hi from '../locales/hi.json';

type Tree = { [key: string]: string | Tree };
type Path = readonly string[];

/** Paths as arrays: some keys (e.g. "trim.tooShort") contain dots themselves. */
function paths(tree: Tree, prefix: Path = []): Path[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[...prefix, key]] : paths(value, [...prefix, key]),
  );
}

function lookup(tree: Tree, path: Path): string | undefined {
  let node: string | Tree | undefined = tree;
  for (const part of path) {
    node = typeof node === 'object' ? node[part] : undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

function placeholders(text: string | undefined): string[] {
  return (text?.match(/{{\s*\w+\s*}}/g) ?? []).sort();
}

const name = (p: Path) => p.join(' > ');

describe('locales', () => {
  it('Hindi has exactly the English keys', () => {
    expect(paths(hi).map(name).sort()).toEqual(paths(en).map(name).sort());
  });

  it('keeps every placeholder in Hindi', () => {
    for (const path of paths(en)) {
      expect([name(path), placeholders(lookup(hi, path))]).toEqual([
        name(path),
        placeholders(lookup(en, path)),
      ]);
    }
  });

  it('has no empty strings', () => {
    for (const path of paths(en)) {
      expect(lookup(en, path)?.trim()).toBeTruthy();
      expect(lookup(hi, path)?.trim()).toBeTruthy();
    }
  });
});

describe('error messages', () => {
  it('resolve through i18next for every export issue code', () => {
    // Issue codes such as "trim.tooShort" are looked up as errors.trim.tooShort.
    const codes = [
      'trim.notFinite',
      'trim.negativeStart',
      'trim.pastEnd',
      'trim.tooShort',
      'speed.invalid',
      'crop.invalidCenter',
      'source.invalid',
      'duration.tooShort',
      'duration.tooLong',
      'codec.unavailable',
    ];
    for (const code of codes) {
      expect([code, lookup(en, ['errors', ...code.split('.')])]).toEqual([
        code,
        expect.any(String),
      ]);
      expect([code, lookup(hi, ['errors', ...code.split('.')])]).toEqual([
        code,
        expect.any(String),
      ]);
    }
  });
});
