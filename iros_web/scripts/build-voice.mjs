import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';

const result = await build({
  entryPoints: ['static/js/roni-voice.js', 'static/js/payments-personal.js', 'static/js/business-access.js'],
  bundle: true, format: 'esm', target: 'es2022', minify: true,
  outdir: 'static/vendor', legalComments: 'eof', write: false,
  // Escape multiline dependency strings before removing trailing whitespace.
  // This preserves their contents, including the audio worklet source.
  supported: { 'template-literal': false },
});
for (const output of result.outputFiles) {
  await writeFile(output.path, output.text.replace(/[\t ]+$/gm, ''));
}
