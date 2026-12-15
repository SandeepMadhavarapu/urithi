const path=require('node:path')
process.chdir(__dirname)
const esbuild=require(require.resolve('esbuild',{paths:[path.resolve('../..'),path.join(require('os').homedir(),'urithi')]}))
esbuild.buildSync({stdin:{contents:"export * from '../../lib/payouts/service';export {parseResultCallback} from '../../lib/integrations/daraja'; export {b2cResult} from '../../tests/integrations/fakes'",resolveDir:__dirname},bundle:true,tsconfig:'../../tsconfig.json',nodePaths:[path.join(require('os').homedir(),'urithi/node_modules')],outfile:'bank.cjs',platform:'node',minify:true})
