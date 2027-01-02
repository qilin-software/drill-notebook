// This repository serves v0.8.4 clients that require the old path and filename.
// Verify the exact WorkbookLM revision before renaming it. Never rebuild or recompress it here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pipeline } = require('node:stream/promises');

const repo = 'qilin-software/drill-notebook';
const tag = 'v0.8.5';
const zip = 'Drill-Notebook-0.8.5-win-x64-portable.zip';
const source = 'WorkbookLM-0.8.5-win-x64-portable.zip';
const expected = '931a2d68cb2f9be3d0879c114ece3a751f341e186ace65d8fa34035294486e1e';
const origin = 'https://github.com/qilin-software/WorkbookLM/releases/download/' + tag + '/';
const api = 'repos/' + repo + '/releases';
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });
const releases = () => JSON.parse(gh('api', api)).filter(r => r.tag_name === tag);
const checksum = expected + '  ' + zip + '\n';
const sideDigest = createHash('sha256').update(checksum).digest('hex');

function verifyAssets(release) {
  assert.equal(release.tag_name, tag);
  assert.equal(release.prerelease, true);
  assert.equal(release.assets.length, 2);
  for (const [name, digest] of [[zip, expected], [zip + '.sha256', sideDigest]]) {
    const asset = release.assets.find(a => a.name === name);
    assert.equal(asset?.state, 'uploaded');
    assert.equal(asset.digest, 'sha256:' + digest);
    if (!release.draft) assert.equal(asset.browser_download_url, 'https://github.com/' + repo + '/releases/download/' + tag + '/' + name);
  }
}

async function publish() {
  assert.equal(process.env.GITHUB_REPOSITORY, repo);
  assert.match(process.env.GITHUB_SHA, /^[0-9a-f]{40}$/);
  const previous = releases();
  assert.ok(previous.length <= 1);
  if (previous.length === 1 && !previous[0].draft) {
    verifyAssets(previous[0]);
    return console.log('Already published and verified', previous[0].html_url);
  }

  const side = await fetch(origin + source + '.sha256');
  assert.ok(side.ok);
  assert.equal((await side.text()).trimEnd(), expected + '  ' + source);
  const response = await fetch(origin + source);
  assert.ok(response.ok && response.body);
  fs.mkdirSync('temp', { recursive: true });
  const file = 'temp/' + zip;
  await pipeline(response.body, fs.createWriteStream(file, { flags: 'wx' }));
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  assert.equal(hash.digest('hex'), expected);
  fs.writeFileSync(file + '.sha256', checksum, { flag: 'wx' });

  const notesFile = 'docs/release/v0.8.5-compatibility.md';
  if (!previous.length) {
    gh('release', 'create', tag, file, file + '.sha256', '--repo', repo, '--draft', '--prerelease',
      '--target', process.env.GITHUB_SHA, '--title', 'WorkbookLM v0.8.5 · Drill Notebook 旧版升级',
      '--notes-file', notesFile);
  }
  const drafts = releases();
  assert.equal(drafts.length, 1);
  const draft = drafts[0];
  assert.equal(draft.draft, true);
  assert.equal(draft.target_commitish, process.env.GITHUB_SHA);
  assert.equal(draft.body.trim().replaceAll('\r\n', '\n'), fs.readFileSync(notesFile, 'utf8').trim().replaceAll('\r\n', '\n'));
  verifyAssets(draft);
  const published = JSON.parse(execFileSync('gh', ['api', '--method', 'PATCH', api + '/' + draft.id, '--input', '-'],
    { encoding: 'utf8', input: JSON.stringify({ draft: false, prerelease: true, make_latest: 'false' }) }));
  assert.equal(published.draft, false);
  verifyAssets(published);
  console.log('Published', published.html_url, expected);
}
publish().catch(error => { console.error(error); process.exitCode = 1; });
