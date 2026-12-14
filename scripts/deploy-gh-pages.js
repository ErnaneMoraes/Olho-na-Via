const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ghpages = require('gh-pages');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectFilesByExt(dirPath, ext) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesByExt(fullPath, ext));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(ext.toLowerCase())) {
      results.push(fullPath);
    }
  }
  return results;
}

function flattenAndRewriteVectorIconFonts(baseUrl) {
  const vectorIconsAssetsDir = path.join(
    DIST_DIR,
    'assets',
    'node_modules',
    '@expo',
    'vector-icons'
  );
  const ttfFiles = collectFilesByExt(vectorIconsAssetsDir, '.ttf');
  if (ttfFiles.length === 0) {
    throw new Error(
      'Nenhum arquivo .ttf de ícone foi encontrado em dist/assets/node_modules/@expo/vector-icons.'
    );
  }

  const fontsOutDir = path.join(DIST_DIR, 'fonts');
  fs.mkdirSync(fontsOutDir, { recursive: true });

  for (const srcFile of ttfFiles) {
    const destFile = path.join(fontsOutDir, path.basename(srcFile));
    fs.copyFileSync(srcFile, destFile);
  }

  fs.rmSync(path.join(DIST_DIR, 'assets', 'node_modules'), { recursive: true, force: true });

  const webJsDir = path.join(DIST_DIR, '_expo', 'static', 'js', 'web');
  const jsFiles = collectFilesByExt(webJsDir, '.js');
  const fontUrlRegex = new RegExp(
    `(?:${escapeRegExp(baseUrl)})?/assets/node_modules/@expo/vector-icons/[^"'\\s\`]*?/([^/"'\\s\`]+\\.ttf)`,
    'g'
  );

  let totalRewrites = 0;
  for (const jsFile of jsFiles) {
    const original = fs.readFileSync(jsFile, 'utf8');
    let fileRewrites = 0;
    const updated = original.replace(fontUrlRegex, (_, fileName) => {
      fileRewrites += 1;
      return `${baseUrl}/fonts/${fileName}`;
    });

    if (fileRewrites > 0) {
      fs.writeFileSync(jsFile, updated, 'utf8');
      totalRewrites += fileRewrites;
    }

    if (/\/assets\/node_modules\/@expo\/vector-icons\/[^"'\s`]*\.ttf/i.test(updated)) {
      throw new Error(
        `Referências antigas de fontes @expo/vector-icons permaneceram em ${path.basename(jsFile)}.`
      );
    }
  }

  console.log(
    `[Olho na Via] Fontes de ícones preparadas em dist/fonts/ (${ttfFiles.length} arquivos .ttf, ${totalRewrites} referências reescritas).`
  );
}

function ensureMobileViewportMeta(indexHtmlPath) {
  let html = fs.readFileSync(indexHtmlPath, 'utf8');

  const viewportTag =
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />';
  const webAppCapableTag = '<meta name="mobile-web-app-capable" content="yes" />';
  const colorSchemeTag = '<meta name="color-scheme" content="light dark" />';
  const themeColorTags = [
    colorSchemeTag,
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF" />',
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#121417" />',
  ].join('\n    ');

  if (/<meta[^>]*name=["']viewport["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta[^>]*name=["']viewport["'][^>]*>/i, viewportTag);
  } else {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${viewportTag}`);
  }

  if (/<meta[^>]*name=["']mobile-web-app-capable["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta[^>]*name=["']mobile-web-app-capable["'][^>]*>/i, webAppCapableTag);
  } else {
    html = html.replace(/<\/title>/i, `</title>\n    ${webAppCapableTag}`);
  }

  html = html.replace(/\s*<meta[^>]*name=["']color-scheme["'][^>]*>/gi, '');
  html = html.replace(/\s*<meta[^>]*name=["']theme-color["'][^>]*>/gi, '');
  html = html.replace(/<\/title>/i, `</title>\n    ${themeColorTags}`);

  if (!html.includes('viewport-fit=cover')) {
    throw new Error('Falha ao garantir meta tag viewport mobile em dist/index.html.');
  }

  fs.writeFileSync(indexHtmlPath, html, 'utf8');
  console.log('[Olho na Via] Meta tags viewport mobile (1:1) aplicadas em dist/index.html.');
}

function readAppVersion() {
  try {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'app.json'), 'utf8'));
    return appJson?.expo?.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function setupPwaArtifacts(baseUrl, indexHtmlPath) {
  const pwaAssetsDir = path.join(ROOT_DIR, 'assets', 'pwa');
  const distIconsDir = path.join(DIST_DIR, 'icons');
  fs.mkdirSync(distIconsDir, { recursive: true });

  const iconFiles = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
  for (const fileName of iconFiles) {
    const srcIcon = path.join(pwaAssetsDir, fileName);
    if (!fs.existsSync(srcIcon)) {
      throw new Error(`Ícone PWA ausente em assets/pwa/${fileName}.`);
    }
    fs.copyFileSync(srcIcon, path.join(distIconsDir, fileName));
  }

  const manifest = {
    id: `${baseUrl}/`,
    name: 'Olho na Via',
    short_name: 'Olho na Via',
    description: 'Mapeamento colaborativo de problemas na via pública',
    start_url: `${baseUrl}/`,
    scope: `${baseUrl}/`,
    display: 'standalone',
    orientation: 'portrait',
    lang: 'pt-BR',
    background_color: '#FFFFFF',
    icons: [
      {
        src: `${baseUrl}/icons/icon-192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${baseUrl}/icons/icon-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${baseUrl}/icons/icon-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  fs.writeFileSync(
    path.join(DIST_DIR, 'manifest.webmanifest'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  const appVersion = readAppVersion();
  const cacheName = `olho-na-via-v${appVersion}-${Date.now()}`;
  const swContent = `const CACHE_NAME = ${JSON.stringify(cacheName)};
const BASE_URL = ${JSON.stringify(baseUrl)};
const CORE_ASSETS = [
  \`\${BASE_URL}/\`,
  \`\${BASE_URL}/index.html\`,
  \`\${BASE_URL}/manifest.webmanifest\`,
  \`\${BASE_URL}/icons/icon-192.png\`,
  \`\${BASE_URL}/icons/icon-512.png\`,
  \`\${BASE_URL}/icons/icon-maskable-512.png\`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(\`\${BASE_URL}/\`)) return;

  if (request.mode === 'navigate' || url.pathname === \`\${BASE_URL}/index.html\`) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(\`\${BASE_URL}/index.html\`))
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith(\`\${BASE_URL}/_expo/\`) ||
    url.pathname.startsWith(\`\${BASE_URL}/fonts/\`) ||
    url.pathname.startsWith(\`\${BASE_URL}/icons/\`) ||
    url.pathname === \`\${BASE_URL}/manifest.webmanifest\`;

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
`;

  fs.writeFileSync(path.join(DIST_DIR, 'sw.js'), swContent, 'utf8');

  let html = fs.readFileSync(indexHtmlPath, 'utf8');
  const pwaHeadTags = [
    `<link rel="manifest" href="${baseUrl}/manifest.webmanifest" />`,
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
    '<meta name="apple-mobile-web-app-title" content="Olho na Via" />',
    `<link rel="apple-touch-icon" href="${baseUrl}/icons/icon-192.png" />`,
  ].join('\n    ');

  if (!/rel=["']manifest["']/i.test(html)) {
    html = html.replace(/<\/head>/i, `    ${pwaHeadTags}\n  </head>`);
  }

  const swRegisterScript = `<script>
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
          navigator.serviceWorker
            .register('${baseUrl}/sw.js', { scope: '${baseUrl}/' })
            .catch(function () {});
        });
      }
    </script>`;

  if (!html.includes(`${baseUrl}/sw.js`)) {
    html = html.replace(/<\/body>/i, `    ${swRegisterScript}\n  </body>`);
  }

  fs.writeFileSync(indexHtmlPath, html, 'utf8');
  console.log('[Olho na Via] Manifesto PWA, ícones e Service Worker configurados em dist/.');
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error('Arquivo .env não encontrado na raiz do projeto.');
  }

  const parsed = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    parsed[key] = value;
  }

  return parsed;
}

function resolveGitHubRepoInfo() {
  let username = 'ErnaneMoraes';
  let repoSlug = 'Olho-na-Via';

  try {
    const remoteUrl = execSync('git remote get-url origin', {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/i);
    if (match) {
      username = match[1];
      repoSlug = match[2];
    }
  } catch {
    // Mantém fallback padrão do repositório configurado
  }

  return { username, repoSlug };
}

function publishToGhPages(distDir) {
  return new Promise((resolve, reject) => {
    ghpages.publish(
      distDir,
      {
        dotfiles: true,
        message: 'deploy: publicar Olho na Via Web no GitHub Pages',
      },
      (err) => {
        if (err) return reject(err);
        resolve();
      }
    );
  });
}

function assertMainBranchForProductionDeploy() {
  const hasForceFlag = process.argv.includes('--force');
  const hasEnvOverride = process.env.ALLOW_NON_MAIN_DEPLOY === '1';

  if (hasForceFlag || hasEnvOverride) {
    console.warn(
      '[Olho na Via] Aviso: override de branch ativado (--force / ALLOW_NON_MAIN_DEPLOY=1). Prosseguindo com o deploy...'
    );
    return;
  }

  let currentBranch = '';
  try {
    currentBranch = execSync('git rev-parse --abbrev-ref HEAD', {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (err) {
    throw new Error(
      `Não foi possível verificar a branch Git atual antes do deploy: ${err?.message || err}`
    );
  }

  if (currentBranch !== 'main') {
    throw new Error(
      `Deploy bloqueado na branch "${currentBranch}". O comando "npm run deploy:web" é restrito à branch "main" (Produção/PRD) para evitar publicação acidental de alterações em desenvolvimento. Faça o merge de "dev" para "main" ("git checkout main && git merge dev && git push origin main") antes de executar o deploy, ou use "--force" / ALLOW_NON_MAIN_DEPLOY=1 apenas se realmente intencional.`
    );
  }
}

async function main() {
  assertMainBranchForProductionDeploy();

  const envFromFile = loadEnvFile(ENV_PATH);
  const mergedEnv = { ...process.env, ...envFromFile };

  if (
    !mergedEnv.EXPO_PUBLIC_SUPABASE_URL ||
    !mergedEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY
  ) {
    throw new Error(
      'Variáveis EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY são obrigatórias no arquivo .env.'
    );
  }

  const { username, repoSlug } = resolveGitHubRepoInfo();
  const baseUrl = `/${repoSlug}`;
  const liveUrl = `https://${username.toLowerCase()}.github.io/${repoSlug}/`;
  const supabaseRedirectUrl = `${liveUrl}**`;

  console.log(`[Olho na Via] Preparando build Web estático para GitHub Pages (${baseUrl})...`);

  fs.rmSync(DIST_DIR, { recursive: true, force: true });

  execSync('npx expo export --platform web', {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: true,
    env: {
      ...mergedEnv,
      GITHUB_PAGES: 'true',
      GITHUB_PAGES_BASE_URL: baseUrl,
    },
  });

  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('Build Web concluído, mas dist/index.html não foi gerado.');
  }

  const indexHtmlContent = fs.readFileSync(indexHtmlPath, 'utf8');
  if (!indexHtmlContent.includes(`${baseUrl}/_expo/`)) {
    console.warn(
      `[Olho na Via] Aviso: dist/index.html não contém referências com prefixo "${baseUrl}/_expo/". Verifique experiments.baseUrl.`
    );
  }

  ensureMobileViewportMeta(indexHtmlPath);
  setupPwaArtifacts(baseUrl, indexHtmlPath);

  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '');
  fs.copyFileSync(indexHtmlPath, path.join(DIST_DIR, '404.html'));

  flattenAndRewriteVectorIconFonts(baseUrl);

  console.log('[Olho na Via] Publicando arquivos estáticos na branch gh-pages...');
  await publishToGhPages(DIST_DIR);

  try {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  } catch {
    // Limpeza auxiliar não crítica
  }

  console.log('');
  console.log('[Olho na Via] Deploy no GitHub Pages concluído com sucesso!');
  console.log(`URL pública do app: ${liveUrl}`);
  console.log(`URL de redirecionamento no Supabase Auth: ${supabaseRedirectUrl}`);
}

main().catch((err) => {
  console.error(`[Olho na Via] Falha no deploy Web: ${err?.message || err}`);
  process.exit(1);
});
