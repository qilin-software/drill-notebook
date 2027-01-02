// 发布配置回归：node --test scripts/test-release-config.mjs（打包行为用例需 Windows + PowerShell 7）。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import afterPack from './after-pack-trim-locales.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// 复用已有打包工具声明的 YAML 依赖，不为配置测试增加应用依赖。
const require = createRequire(import.meta.url);
const builderRequire = createRequire(require.resolve('app-builder-lib/package.json'));
const { load } = builderRequire('js-yaml');
const workflow = load(readFileSync(join(root, '.github/workflows/release-portable.yml'), 'utf8'));
const job = workflow.jobs['build-windows'];
const steps = job.steps;
const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const defaultTag = workflow.on.workflow_dispatch.inputs.version.default;
const defaultVersion = defaultTag.replace(/^v/, '');
const rcTag = `${defaultTag}-rc.1`;
const mavenCommand = 'mvn --batch-mode --show-version --no-transfer-progress -f backend/pom.xml';

test('WorkbookLM 保留旧版便携更新器识别的程序名和应用 ID', () => {
  assert.equal(packageJson.productName, 'WorkbookLM');
  assert.equal(packageJson.build.productName, packageJson.productName);
  assert.equal(packageJson.build.win.executableName, 'Drill Notebook');
  assert.equal(packageJson.build.appId, 'com.drillnotebook.app');
});

test('工作流生成的 WorkbookLM 预发行标题和附件能被便携更新器识别', () => {
  const { releaseOf, selectPending, REPOSITORY_URL } = require('../electron-dist/update-feed.js');
  assert.equal(REPOSITORY_URL, 'https://github.com/qilin-software/WorkbookLM');
  const publish = steps.find(step => step.uses?.startsWith('softprops/action-gh-release@')).with;
  for (const tag of [defaultTag, rcTag]) {
    const version = tag.slice(1);
    const name = publish.name.replace('${{ steps.ver.outputs.tag }}', tag);
    const assets = publish.files.trim().split(/\r?\n/).map(file => {
      const filename = file.replace('${{ steps.ver.outputs.version }}', version).split('/').pop();
      return { name: filename, size: 128, browser_download_url: `${REPOSITORY_URL}/releases/download/${tag}/${filename}` };
    });
    const release = releaseOf({ name, tag_name: tag, prerelease: publish.prerelease, assets });
    assert.equal(release?.name, `WorkbookLM ${tag}`);
    assert.equal(release.url, `${REPOSITORY_URL}/releases/tag/${tag}`);
    assert.equal(assets[0].name, `WorkbookLM-${version}-win-x64-portable.zip`);
    assert.equal(assets[1].name, assets[0].name + '.sha256');
    assert.equal(release.asset?.name, assets[0].name);
    assert.equal(release.checksum?.name, assets[1].name);
    assert.deepEqual(selectPending([release], '0.8.4', version), [release]);
  }
});

test('翻页启动页和主进程一起打包，独立于前端构建与网络', () => {
  const file = 'resources/icon/startup.html';
  assert.ok(packageJson.build.files.includes(file));
  const page = readFileSync(join(root, file), 'utf8');
  assert.doesNotMatch(page, /<script|<link|<iframe|\bsrc=/i);
  assert.match(page, /prefers-reduced-motion:\s*reduce/);
  assert.ok(packageJson.dependencies.koffi);
  assert.ok(packageJson.build.asarUnpack.includes('node_modules/@koromix/koffi-win32-*/**/*.node'));
  assert.equal(packageJson.build.afterPack, 'scripts/after-pack-trim-locales.mjs');
});

test('Windows 打包缺少图标或透明翻页原生组件时阻止发布', async t => {
  const dir = fixture(t);
  const appOutDir = join(dir, 'dist/win-unpacked');
  const context = { appOutDir, electronPlatformName: 'win32' };
  mkdirSync(join(appOutDir, 'locales'), { recursive: true });
  await assert.rejects(afterPack(context), /icon\.ico/);
  const resources = join(appOutDir, 'resources');
  mkdirSync(join(resources, 'icon'), { recursive: true });
  for (const name of ['icon.ico', 'icon.png']) copyFileSync(join(root, 'resources/icon', name), join(resources, 'icon', name));
  await assert.rejects(afterPack(context), /koffi\.node/);
  const native = join(resources, 'app.asar.unpacked/node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node');
  mkdirSync(dirname(native), { recursive: true });
  writeFileSync(native, 'fixture');
  await afterPack(context);
});

test('发布默认值、预发行渠道与 PowerShell 7 入口保持一致', () => {
  assert.equal(defaultTag, 'v0.8.5');
  assert.equal(workflow.on.workflow_dispatch.inputs.publish_release.default, false);
  assert.equal(steps.find(step => step.uses?.startsWith('softprops/action-gh-release@')).with.prerelease, true);
  assert.equal(steps.find(step => step.uses?.startsWith('softprops/action-gh-release@')).with.make_latest, 'false');
  const packageScript = readFileSync(join(root, 'scripts/package-portable.ps1'), 'utf8');
  assert.equal(packageScript.match(/\[string\]\$Version = '([^']+)'/)?.[1], defaultVersion);
  assert.equal(job.defaults.run.shell, 'pwsh');
  assert.match(packageJson.scripts['package:portable'], /^pwsh .* -File scripts\/package-portable\.ps1$/);
});

test('干净检出先编译发布模块，配置检查通过后构建发布，不重复本地业务全量测试', () => {
  const install = steps.findIndex(step => step.run === 'npm ci');
  const electronBuild = steps.findIndex(step => step.run === 'npm run build:electron');
  const build = steps.findIndex(step => step.run === 'npm run build:frontend');
  assert.ok(install >= 0 && electronBuild > install && build > electronBuild);
  for (const command of ['node --test scripts/test-release-config.mjs']) {
    const index = steps.findIndex(step => step.run === command);
    assert.ok(index > electronBuild && index < build, `${command} 必须在 Electron 编译后、前端构建前`);
    assert.equal(steps[electronBuild]['continue-on-error'], undefined);
    assert.equal(steps[electronBuild].if, undefined);
    assert.equal(steps[index]['continue-on-error'], undefined);
    assert.equal(steps[index].if, undefined);
  }
  const commands = steps.map(step => step.run ?? '').join('\n');
  assert.doesNotMatch(commands, /npm (?:run )?test(?::(?:frontend|backend|electron|rag))?\b|npm (?:--workspace|--prefix) frontend (?:run )?test\b|\bvitest\s+run\b|\bmvn[^\n]*\b(?:test|verify)\s*(?:\n|$)/);
  assert.equal(job['continue-on-error'], undefined);
  const pack = steps.findIndex(step => step.run?.includes('npx electron-builder'));
  const release = steps.findIndex(step => step.uses?.startsWith('softprops/action-gh-release@'));
  assert.ok(pack > build && release > pack);
  assert.match(steps[pack].run, /--publish never --config\.extraMetadata\.version=/);
  assert.equal(job.if, "github.repository != 'qilin-software/drill-notebook'");
  assert.equal(steps[release].if, "(github.event_name == 'push' && github.ref_type == 'tag') || (github.event_name == 'workflow_dispatch' && inputs.publish_release == true)");
  assert.equal(steps[release].with.overwrite_files, false);
  assert.equal(steps[release].with.name, packageJson.productName + ' ${{ steps.ver.outputs.tag }}');
  assert.equal(steps[release].with.target_commitish, '${{ github.sha }}');
  assert.equal(steps[release].with.body_path, '${{ steps.notes.outputs.path }}');
  assert.equal(steps[release].with.fail_on_unmatched_files, true);
  const artifact = steps.find(step => step.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(artifact.if, undefined);
  assert.equal(artifact.with.name, packageJson.productName + '-${{ steps.ver.outputs.version }}-win-x64-portable');
  assert.equal(artifact.with['if-no-files-found'], 'error');
  const archive = 'dist/WorkbookLM-${{ steps.ver.outputs.version }}-win-x64-portable.zip';
  const assets = [archive, `${archive}.sha256`];
  assert.deepEqual(steps[release].with.files.trim().split(/\r?\n/), assets);
  assert.deepEqual(artifact.with.path.trim().split(/\r?\n/), assets);
  const notes = steps.findIndex(step => step.id === 'notes');
  assert.ok(notes > steps.findIndex(step => step.id === 'ver') && notes < install);
  assert.equal(steps[notes].if, undefined);
  assert.equal(steps[notes]['continue-on-error'], undefined);
  const notesBody = readFileSync(join(root, `docs/release/${defaultTag}-release-notes.md`), 'utf8');
  assert.ok(notesBody.startsWith(`# ${packageJson.productName} ${defaultTag} 预发行说明`));
  assert.ok(notesBody.includes(`WorkbookLM-${defaultVersion}-win-x64-portable.zip`));
});

test('v0.8.5 发布说明首先单列改名和换标，并说明升级建议与旧版兼容性', () => {
  const notes = readFileSync(join(root, 'docs/release/v0.8.5-release-notes.md'), 'utf8');
  const first = notes.split(/^## /m)[1];
  assert.match(first, /^Drill Notebook 更名为 WorkbookLM.*图标/);
  assert.match(first, /建议升级到 v0\.8\.5/);
  assert.match(first, /v0\.8\.4.*设置 → 关于 → 检查更新.*立即更新/);
  assert.doesNotMatch(first, /v0\.8\.4.*手动更新/);
  assert.match(notes, /已是 WorkbookLM v0\.8\.5.*GitHub 主页.*手动更新一次/);
  assert.match(notes, /相同版本号不会触发自动替换/);
  const download = 'https://github.com/qilin-software/WorkbookLM/releases/download/v0.8.5/WorkbookLM-0.8.5-win-x64-portable.zip';
  for (const suffix of ['', '.sha256']) assert.ok(notes.includes(`](${download}${suffix})`));
  assert.match(notes, /https:\/\/github\.com\/qilin-software\/WorkbookLM\/releases\/tag\/v0\.8\.5/);
  assert.match(notes, /Drill Notebook\.exe/);
  assert.match(notes, /schema 22 升至 23/);
});

test('云端后端使用预装 Maven 跳过测试执行，保留 Java 17 编译和 JAR 产物路径', () => {
  const configCheck = steps.findIndex(step => step.run === 'node --test scripts/test-release-config.mjs');
  const backendBuild = steps.findIndex(step => step.name.startsWith('构建后端 jar'));
  const pack = steps.findIndex(step => step.run?.includes('npx electron-builder'));
  assert.ok(configCheck >= 0 && backendBuild > configCheck && pack > backendBuild);
  assert.equal(steps.findIndex(step => step.name === '后端全量测试'), -1);
  assert.equal(steps.findIndex(step => step.name === '前端全量测试'), -1);
  assert.equal(steps[backendBuild].run, `${mavenCommand} -DskipTests package`);
  assert.equal(steps[backendBuild]['continue-on-error'], undefined);
  assert.equal(steps[backendBuild].if, undefined);
  assert.doesNotMatch(steps.map(step => step.run ?? '').join('\n'), /\bmvnw(?:\.cmd)?\b|npm run (?:test|build):backend/);
  assert.equal(steps.find(step => step.uses?.startsWith('actions/setup-java@')).with['java-version'], '17');
  assert.equal(packageJson.scripts['test:backend'], 'mvnw.cmd -f backend/pom.xml test');
  assert.deepEqual(packageJson.build.extraResources.find(resource => resource.to === 'backend/app.jar'), {
    from: 'backend/target/drill-notebook-backend-0.1.0.jar', to: 'backend/app.jar',
  });
});

const fixtureRoot = join(root, 'temp');
function fixture(t, builderExit = 0) {
  mkdirSync(fixtureRoot, { recursive: true });
  const dir = mkdtempSync(join(fixtureRoot, 'release-config-test-'));
  t.after(() => {
    // 仅删除本测试刚创建的工作区内临时目录。
    const fixturePath = relative(fixtureRoot, dir);
    assert.ok(fixturePath && !fixturePath.startsWith(`..${sep}`) && !fixturePath.includes(sep));
    rmSync(dir, { recursive: true, force: true });
  });
  for (const file of ['jre/bin/java.exe', 'frontend/dist/index.html', 'electron-dist/main.js', 'backend/target/drill-notebook-backend-0.1.0.jar']) {
    const path = join(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, 'fixture');
  }
  mkdirSync(join(dir, 'scripts'));
  copyFileSync(join(root, 'scripts/package-portable.ps1'), join(dir, 'scripts/package-portable.ps1'));
  copyFileSync(join(root, 'scripts/generate-update-metadata.mjs'), join(dir, 'scripts/generate-update-metadata.mjs'));
  for (const name of ['program-manifest', 'update-feed', 'update-fs']) copyFileSync(join(root, `electron-dist/${name}.js`), join(dir, `electron-dist/${name}.js`));
  writeFileSync(join(dir, 'scripts/build-updater.ps1'), "New-Item -ItemType Directory -Path updater/target/release -Force | Out-Null\n[IO.File]::WriteAllText((Join-Path (Get-Location) 'updater/target/release/drill-updater.exe'), 'fixture')\n");
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true });
  writeFileSync(join(dir, 'node_modules/.bin/electron-builder.cmd'), [
    '@echo off',
    '>builder-args.txt echo %*',
    `if ${builderExit} NEQ 0 exit /b ${builderExit}`,
    'if not exist "dist\\win-unpacked" mkdir "dist\\win-unpacked"',
    '>"dist\\win-unpacked\\Drill Notebook.exe" echo fixture',
    'mkdir "dist\\win-unpacked\\resources\\backend" "dist\\win-unpacked\\resources\\jre\\bin" "dist\\win-unpacked\\resources\\updater"',
    '>"dist\\win-unpacked\\resources\\app.asar" echo fixture',
    '>"dist\\win-unpacked\\resources\\backend\\app.jar" echo fixture',
    '>"dist\\win-unpacked\\resources\\jre\\bin\\java.exe" echo fixture',
    '>"dist\\win-unpacked\\resources\\updater\\drill-updater.exe" echo fixture',
    'exit /b 0',
    '',
  ].join('\r\n'));
  return dir;
}

function runPackage(dir, args = []) {
  const result = spawnSync('pwsh', ['-NoProfile', '-File', join(dir, 'scripts/package-portable.ps1'), ...args], {
    // 从非仓库根目录启动，检查构建命令及压缩路径是否都锚定脚本所属仓库。
    cwd: join(dir, 'scripts'), encoding: 'utf8', timeout: 30000, windowsHide: true,
  });
  assert.ifError(result.error);
  return result;
}

function runArtifactCheck(dir) {
  const script = join(dir, 'scripts/check-artifacts.ps1');
  writeFileSync(script, steps.find(step => step.name === '校验产物').run
    .replaceAll('${{ steps.ver.outputs.version }}', defaultVersion));
  const result = spawnSync('pwsh', ['-NoProfile', '-File', script], {
    cwd: dir, encoding: 'utf8', timeout: 30000, windowsHide: true,
  });
  assert.ifError(result.error);
  return result;
}

const windowsOnly = { skip: process.platform !== 'win32' };
test('发布说明按完整版本选择，预发行复用同版正文，缺失或空白立即失败', windowsOnly, t => {
  mkdirSync(fixtureRoot, { recursive: true });
  const dir = mkdtempSync(join(fixtureRoot, 'release-notes-test-'));
  t.after(() => {
    const fixturePath = relative(fixtureRoot, dir);
    assert.ok(fixturePath && !fixturePath.startsWith(`..${sep}`) && !fixturePath.includes(sep));
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync(join(dir, 'docs/release'), { recursive: true });
  const baseTags = ['v0.7.1', 'v0.7.2', 'v0.7.3', 'v0.7.30', 'v0.8.0', 'v0.8.1', 'v0.8.2', 'v0.8.3', 'v0.8.4', defaultTag];
  for (const tag of baseTags) {
    writeFileSync(join(dir, `docs/release/${tag}-release-notes.md`), `# ${tag} 发布说明\n`);
  }
  writeFileSync(join(dir, 'docs/release/v0.7.4-release-notes.md'), ' \n');
  const script = join(dir, 'select-notes.ps1');
  const output = join(dir, 'notes-output.txt');
  writeFileSync(script, steps.find(step => step.id === 'notes').run);
  for (const tag of [...baseTags, ...baseTags.map(base => `${base}-rc.1`), 'v0.7.4', 'v0.7.5']) {
    const result = spawnSync('pwsh', ['-NoProfile', '-File', script], {
      cwd: dir, encoding: 'utf8', timeout: 30000, windowsHide: true,
      env: { ...process.env, RELEASE_TAG: tag, GITHUB_OUTPUT: output },
    });
    assert.ifError(result.error);
    if (tag === 'v0.7.4' || tag === 'v0.7.5') {
      assert.notEqual(result.status, 0, `不应发布缺少正文的版本：${tag}`);
      assert.equal(existsSync(output), false);
    } else {
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(readFileSync(output, 'utf8').trim(), `path=docs/release/${tag.split('-')[0]}-release-notes.md`);
      rmSync(output);
    }
  }
});

test('云端版本校验拒绝路径、命令及多行输入，正常输出发布版本', windowsOnly, t => {
  const dir = fixture(t);
  const script = join(dir, 'scripts/validate-version.ps1');
  const output = join(dir, 'version-output.txt');
  writeFileSync(script, steps.find(step => step.id === 'ver').run);
  for (const version of [defaultTag, rcTag, '../outside', `${defaultTag};echo bad`, `${defaultTag}\ntag=other`, `${defaultTag}\n`, defaultVersion]) {
    const valid = version === defaultTag || version === rcTag;
    const result = spawnSync('pwsh', ['-NoProfile', '-File', script], {
      cwd: dir, encoding: 'utf8', timeout: 30000, windowsHide: true,
      env: { ...process.env, RAW: version, GITHUB_OUTPUT: output },
    });
    assert.ifError(result.error);
    if (valid) {
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(readFileSync(output, 'utf8').trim().split(/\r?\n/), [
        `tag=${version}`, `version=${version.slice(1)}`,
      ]);
      rmSync(output);
    } else {
      assert.notEqual(result.status, 0, `不应接受版本：${version}`);
      assert.equal(existsSync(output), false);
    }
  }
});

test('本地默认版本与 CI 一致，同版本 ZIP 和校验文件通过云端产物检查', windowsOnly, t => {
  const dir = fixture(t);
  const result = runPackage(dir);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const args = readFileSync(join(dir, 'builder-args.txt'), 'utf8');
  assert.ok(args.includes(`--config.extraMetadata.version=${defaultVersion}`));
  assert.ok(args.includes('--publish never'));
  const archive = join(dir, `dist/WorkbookLM-${defaultVersion}-win-x64-portable.zip`);
  assert.ok(existsSync(archive));
  assert.ok(existsSync(`${archive}.sha256`));
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
  assert.equal(readFileSync(`${archive}.sha256`, 'utf8').trim(), `${digest}  WorkbookLM-${defaultVersion}-win-x64-portable.zip`);
  assert.equal(existsSync(join(dir, `dist/Drill-Notebook-${defaultVersion}-win-x64-portable.zip`)), false);
  const accepted = runArtifactCheck(dir);
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  rmSync(`${archive}.sha256`);
  const missingChecksum = runArtifactCheck(dir);
  assert.notEqual(missingChecksum.status, 0);
  assert.match(missingChecksum.stderr, /\.zip\.sha256/);
});

test('自定义版本去除 v 前缀，应用版本与 ZIP 名称一致', windowsOnly, t => {
  const dir = fixture(t);
  const result = runPackage(dir, ['-Version', rcTag]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(readFileSync(join(dir, 'builder-args.txt'), 'utf8').includes(`--config.extraMetadata.version=${defaultVersion}-rc.1`));
  assert.ok(existsSync(join(dir, `dist/WorkbookLM-${defaultVersion}-rc.1-win-x64-portable.zip`)));
});

test('非法版本在构建和写入产物前被拒绝', windowsOnly, t => {
  const dir = fixture(t);
  for (const version of ['../outside', 'v0.6.3;echo bad', '0.6.3\n', '0.6', '']) {
    const result = runPackage(dir, ['-Version', version]);
    assert.notEqual(result.status, 0, `不应接受版本：${version}`);
  }
  assert.equal(existsSync(join(dir, 'builder-args.txt')), false);
  assert.equal(existsSync(join(dir, 'dist')), false);
});

test('打包命令失败立即停止，不生成成功假象', windowsOnly, t => {
  const dir = fixture(t, 9);
  const result = runPackage(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /exit code 9/);
  assert.equal(existsSync(join(dir, `dist/WorkbookLM-${defaultVersion}-win-x64-portable.zip`)), false);
});

test('缺少内嵌 JRE 时拒绝调用打包工具', windowsOnly, t => {
  const dir = fixture(t);
  rmSync(join(dir, 'jre/bin/java.exe'));
  const result = runPackage(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Embedded JRE is missing/);
  assert.equal(existsSync(join(dir, 'builder-args.txt')), false);
});
