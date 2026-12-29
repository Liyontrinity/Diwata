import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let ts;
try {
  ts = require('typescript');
} catch (error) {
  console.error(
    '❌  [typecheck-shards] 加载 typescript 失败，guard 拒绝放行：',
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(DESKTOP, '..', '..');
const BASE = 'tsconfig.json';
const SHARDS = ['tsconfig.main.json', 'tsconfig.main-tests.json', 'tsconfig.main-tests-b.json', 'tsconfig.renderer.json', 'tsconfig.prod.json'];

// Registered TypeScript projects. Any tsconfig*.json found under apps/ or packages/
// that is NOT in this set causes the guard to fail.
const REGISTERED = new Set([
  'apps/cindy-headless/tsconfig.json',
  'apps/desktop/scripts/fixtures/plugin-sharing/tsconfig.json',
  'apps/desktop/tsconfig.json',
  'apps/desktop/tsconfig.main-tests-b.json',
  'apps/desktop/tsconfig.main-tests.json',
  'apps/desktop/tsconfig.main.json',
  'apps/desktop/tsconfig.prod.json',
  'apps/desktop/tsconfig.renderer.json',
  'apps/host/tsconfig.json',
  'apps/mobile/tsconfig.json',
  'apps/pi-bin/linux-x64/examples/tsconfig.json',
  'apps/remote-daemon/tsconfig.json',
  'packages/agent-net-protocol/tsconfig.json',
  'packages/agent-net-relay/tsconfig.json',
  'packages/agent-net/bench/tsconfig.json',
  'packages/agent-net/tsconfig.json',
  'packages/anthropic-compat-proxy/tsconfig.json',
  'packages/anthropic-responses-bridge/tsconfig.json',
  'packages/auth-client/tsconfig.json',
  'packages/browser-control-runtime/tsconfig.json',
  'packages/cindy-tools/tsconfig.json',
  'packages/design-tokens/tsconfig.json',
  'packages/device-link-protocol/tsconfig.json',
  'packages/device-link-relay/tsconfig.json',
  'packages/device-link-sharing/tsconfig.json',
  'packages/device-link/tsconfig.json',
  'packages/embedding-client/tsconfig.json',
  'packages/file-browser-core/tsconfig.json',
  'packages/github-client/tsconfig.json',
  'packages/gitlab-client/tsconfig.json',
  'packages/heartbeat-client/tsconfig.json',
  'packages/lizi-im/tsconfig.json',
  'packages/lizi-mcps/tsconfig.json',
  'packages/maker-cc-manager/tsconfig.json',
  'packages/maker-core/tsconfig.json',
  'packages/maker-pi-manager/tsconfig.json',
  'packages/maker-remote-ssh/tsconfig.json',
  'packages/maker-scheduler/tsconfig.json',
  'packages/maker-shared/tsconfig.json',
  'packages/model-compat/tsconfig.json',
  'packages/model-providers/tsconfig.json',
  'packages/orca-workflow/tsconfig.json',
  'packages/plugin-protocol/tsconfig.json',
  'packages/project-context/tsconfig.json',
  'packages/remote-file-service/tsconfig.json',
  'packages/responses-anthropic-bridge/tsconfig.json',
  'packages/responses-chat-bridge/tsconfig.json',
  'packages/slack-hook-protocol/tsconfig.json',
  'packages/voice-input-core/tsconfig.json',
  'packages/wechat-ilink/tsconfig.json',
  'packages/opencli-vendor/tsconfig.json',
]);

const host = {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic(diagnostic) {
    console.error(
      '❌  [typecheck-shards] 配置无法解析：',
      ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
    );
    process.exit(1);
  },
};

const filesOf = (configFile) => {
  const fullPath = path.isAbsolute(configFile)
    ? configFile
    : path.join(DESKTOP, configFile);
  const parsed = ts.getParsedCommandLineOfConfigFile(fullPath, {}, host);
  if (!parsed) {
    console.error(`❌  [typecheck-shards] 无法解析 ${configFile}`);
    process.exit(1);
  }
  if (parsed.errors.length > 0) {
    console.error(`❌  [typecheck-shards] ${configFile} 有配置错误：`);
    for (const diagnostic of parsed.errors) {
      console.error(
        `      ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
      );
    }
    process.exit(1);
  }
  return new Set(
    parsed.fileNames.map((file) =>
      path.relative(DESKTOP, file).split(path.sep).join('/'),
    ),
  );
};

// --- Shard coverage check (desktop) ---
const baseFiles = filesOf(BASE);
const shardFiles = new Map(SHARDS.map((file) => [file, filesOf(file)]));
const union = new Set();
for (const files of shardFiles.values()) {
  for (const file of files) union.add(file);
}

const missing = [...baseFiles].filter((file) => !union.has(file)).sort();
if (missing.length > 0) {
  console.error(
    `❌  [typecheck-shards] FAIL — 有 ${missing.length} 个原单片会检查的文件不在任何 typecheck 分片里：`,
  );
  for (const file of missing) console.error(`      ${file}`);
  console.error(
    `    Fix: 把它加进 ${SHARDS.join(' / ')} 之一的 include（或别在那里 exclude 它）。`,
  );
  process.exit(1);
}

// --- Unregistered tsconfig check (repo-wide) ---
function walkTsconfigs(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.cindy-worktrees') continue;
      results.push(...walkTsconfigs(full));
    } else if (entry.isFile() && /^tsconfig(\..*)?\.json$/.test(entry.name)) {
      results.push(path.relative(REPO_ROOT, full).split(path.sep).join('/'));
    }
  }
  return results;
}

const found = walkTsconfigs(path.join(REPO_ROOT, 'apps')).concat(
  walkTsconfigs(path.join(REPO_ROOT, 'packages')),
);
const unregistered = found.filter((f) => !REGISTERED.has(f)).sort();
if (unregistered.length > 0) {
  console.error(
    `❌  [typecheck-shards] FAIL — 有 ${unregistered.length} 个未注册的 TypeScript 项目：`,
  );
  for (const f of unregistered) console.error(`      ${f}`);
  console.error(
    '    Fix: 将其加入 REGISTERED 集合（或移除该 tsconfig）。',
  );
  process.exit(1);
}

for (const [file, files] of shardFiles) {
  console.log(`ℹ️  [typecheck-shards] ${file}: ${files.size} 个文件`);
}
console.log(
  `✅  [typecheck-shards] PASS — ${SHARDS.join(' + ')} 覆盖原 tsconfig.json 的 ${baseFiles.size} 个文件（分片合计 ${union.size}）`,
);
console.log(
  `✅  [typecheck-shards] PASS — ${found.length} 个 TypeScript 项目全部已注册`,
);
