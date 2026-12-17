import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const distAssetsDir = path.join(rootDir, 'dist', 'assets');
if (!fs.existsSync(distAssetsDir)) {
  throw new Error('dist/assets not found. Run "npm run build" first.');
}

const cssFile = fs
  .readdirSync(distAssetsDir)
  .find((f) => f.startsWith('index-') && f.endsWith('.css'));

if (!cssFile) {
  throw new Error('Compiled CSS file not found in dist/assets.');
}

const cssContent = fs
  .readFileSync(path.join(distAssetsDir, cssFile), 'utf8')
  .replace(/<\/style/gi, '\\3c /style');

const pwaVirtualPlugin = {
  name: 'standalone-singlefile-stubs',
  setup(build) {
    build.onResolve({ filter: /^virtual:pwa-register$/ }, () => ({
      path: 'virtual:pwa-register',
      namespace: 'pwa-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'pwa-stub' }, () => ({
      contents: 'export function registerSW() {}',
      loader: 'js',
    }));
    build.onResolve({ filter: /\.css$/ }, () => ({
      path: 'stub.css',
      namespace: 'css-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'css-stub' }, () => ({
      contents: '',
      loader: 'js',
    }));
  },
};

const jsResult = await esbuild.build({
  entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  write: false,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  plugins: [pwaVirtualPlugin],
});

const appJs = jsResult.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const iconSvgBase64 = fs
  .readFileSync(path.join(rootDir, 'public', 'icon.svg'))
  .toString('base64');

const workerCode = fs.readFileSync(
  path.join(rootDir, 'public', 'ocr', 'worker.min.js'),
  'utf8'
);
const coreCode = fs.readFileSync(
  path.join(rootDir, 'public', 'ocr', 'core', 'tesseract-core-lstm.wasm.js'),
  'utf8'
);
const langBase64 = fs
  .readFileSync(path.join(rootDir, 'public', 'ocr', 'lang', 'eng.traineddata.gz'))
  .toString('base64');

const ocrBundleJson = JSON.stringify({
  workerCode,
  coreCode,
  langBase64,
}).replace(/<\/script/gi, '\\u003c/script');

const standaloneHtml = `<!doctype html>
<html lang="hi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer" />
    <title>PadhoGuide — ऑफ़लाइन इंग्लिश से हिंदी रीडर</title>
    <meta name="description" content="बिना इंटरनेट और बिना किसी API खर्च के इंग्लिश किताब के चैप्टर की फोटो खींचकर उसका उच्चारण (कैसे पढ़ें) और हिंदी अनुवाद देखें।" />
    <meta name="theme-color" content="#1D4ED8" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${iconSvgBase64}" />
    <style>${cssContent}</style>
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased">
    <div id="root"></div>
    <script>
      window.__SINGLE_FILE_HTML__ = true;
      window.__OFFLINE_OCR_BUNDLE__ = ${ocrBundleJson};
    </script>
    <script>${appJs}</script>
  </body>
</html>
`;

const publicOut = path.join(rootDir, 'public', 'PadhoGuide.html');
const distOut = path.join(rootDir, 'dist', 'PadhoGuide.html');

fs.writeFileSync(publicOut, standaloneHtml, 'utf8');
fs.writeFileSync(distOut, standaloneHtml, 'utf8');

const sizeMb = (Buffer.byteLength(standaloneHtml, 'utf8') / (1024 * 1024)).toFixed(2);
console.log(`Generated standalone PadhoGuide.html (${sizeMb} MB) at public/PadhoGuide.html and dist/PadhoGuide.html`);
