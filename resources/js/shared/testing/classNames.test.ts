import { compile } from 'tailwindcss';
import tailwind from 'tailwindcss/index.css?raw';
import ts from 'typescript';
import { expect, it } from 'vitest';
import stylesheet from '../../../css/app.css?raw';

const MARKERS = ['group', 'peer'];
const sources = import.meta.glob<string>(['../../**/*.tsx', '!../../**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const configs = import.meta.glob<object>('../../../../tailwind.config.js', {
  import: 'default',
  eager: true,
});

const classNamesIn = (file: string, text: string) => {
  const found: string[] = [];
  const visit = (node: ts.Node, styled: boolean): void => {
    if (ts.isJsxAttribute(node)) {
      const names = /classname$/i.test(node.name.getText());
      ts.forEachChild(node, (child) => visit(child, names));
    } else if (ts.isCallExpression(node)) {
      const names = node.expression.getText() === 'cn';
      ts.forEachChild(node, (child) => visit(child, names));
    } else if (styled && ts.isBinaryExpression(node)) {
      visit(node.right, true);
    } else if (styled && ts.isConditionalExpression(node)) {
      visit(node.whenTrue, true);
      visit(node.whenFalse, true);
    } else if (styled && ts.isStringLiteralLike(node)) {
      found.push(...node.text.split(/\s+/));
    } else if (styled && ts.isTemplateExpression(node)) {
      const pattern = node
        .getText()
        .slice(1, -1)
        .replace(/\$\{[^}]*\}/g, '*');
      found.push(...pattern.split(/\s+/).filter((name) => name !== '*'));
    } else {
      ts.forEachChild(node, (child) => visit(child, styled));
    }
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), false);
  return found.filter(Boolean);
};

it('uses only class names that exist', async () => {
  const { build } = await compile(stylesheet, {
    loadStylesheet: async (path) => ({ path, base: '', content: tailwind }),
    loadModule: async (path) => ({ path, base: '', module: Object.values(configs)[0] }),
  });
  const used = Object.entries(sources).flatMap(([file, text]) =>
    classNamesIn(file, text).map((name) => ({ file, name }))
  );
  const choices = [...stylesheet.matchAll(/@source inline\("([^"]+)"\)/g)].map(([, pattern]) =>
    pattern.replace(/\{[^}]*\}/, '*')
  );
  const css = build(used.map(({ name }) => name));
  const exists = (name: string) =>
    [...MARKERS, ...choices].includes(name) || css.includes(`.${name.replace(/[^\w-]/g, '\\$&')}`);

  expect(used.length).toBeGreaterThan(1000);
  expect(used.filter(({ name }) => !exists(name))).toEqual([]);
});
