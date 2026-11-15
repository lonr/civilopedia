// Read texture metadata with BLP Studio's parser from a local source checkout.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const [checkout, ...packages] = process.argv.slice(2);
const core = join(checkout, 'src/core');

function moduleUrl(source) {
  return 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
}

function compile(name) {
  return ts.transpileModule(readFileSync(join(core, name + '.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const registry = moduleUrl(compile('type-registry'));
const parserSource = compile('blp-parser').replaceAll("'./type-registry'", JSON.stringify(registry));
const { BLPParser } = await import(moduleUrl(parserSource));
const index = {};
for (const packagePath of packages) {
  const parser = new BLPParser(packagePath);
  parser.parse();
  const textures = [];
  for (const entry of parser.iterEntriesByType('BLP::TextureEntry')) {
    const row = parser.deserializeAlloc(entry);
    textures.push({
      name: row.m_Name,
      width: row.m_nWidth,
      height: row.m_nHeight,
      depth: row.m_nDepth,
      arraySize: row.m_nArraySize,
      mipCount: row.m_nMips,
      format: row.m_eFormat,
      swizzle: row.m_nPackedSwizzleMask,
    });
  }
  index[packagePath] = textures;
}
process.stdout.write(JSON.stringify(index));
