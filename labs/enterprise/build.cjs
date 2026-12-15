// bank.cjs is generated from the checkout. Never bundle the desk or contact a provider.
const path = require('node:path');
const esbuild = require('esbuild');

esbuild.buildSync({
  stdin: {
    contents: [
      "export * from '../../lib/payouts/service'",
      "export {parseResultCallback} from '../../lib/integrations/daraja'",
      "export {b2cResult} from '../../tests/integrations/fakes'",
    ].join(';\n'),
    resolveDir: __dirname,
  },
  bundle: true,
  tsconfig: path.resolve(__dirname, '../../tsconfig.json'),
  nodePaths: (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean),
  outfile: path.join(__dirname, 'bank.cjs'),
  platform: 'node',
  minify: true,
});
