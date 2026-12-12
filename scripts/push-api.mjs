/**
 * 在 github.com 的 git 端点被代理拦截（502 / CONNECT tunnel failed）时，
 * 用 GitHub Git Data API 推送当前 HEAD。
 *
 * 关键点：blob 内容取自 git 对象库（`git cat-file blob HEAD:<path>`），
 * 而不是工作区文件 —— 否则 core.autocrlf=true 会把 CRLF 传上去，导致远程树与本地不一致。
 * 同时沿用本地提交的 author / committer 与时间，API 生成的提交 sha 与本地完全相同。
 *
 * 用法：
 *   node scripts/push-api.mjs            # 只推提交
 *   node scripts/push-api.mjs v0.2.5     # 推提交并创建/更新同名 Release
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'

const REPO = 'MIAOPANGCI/LowCode-Studio'
const branch = 'master'
const tagArg = process.argv[2] || ''

const token = execSync('printf "protocol=https\\nhost=github.com\\n\\n" | git credential fill', {
  encoding: 'utf8'
})
  .split('\n')
  .find((l) => l.startsWith('password='))
  ?.slice('password='.length)

if (!token) {
  console.error('未找到 GitHub 凭据（git credential fill 为空）')
  process.exit(1)
}

const api = async (method, url, body) => {
  const res = await fetch('https://api.github.com' + url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'LowCode-Studio'
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  if (!res.ok && res.status !== 422) {
    throw new Error(`${method} ${url} → ${res.status} ${String(text).slice(0, 300)}`)
  }
  return { ok: res.ok, status: res.status, data }
}

const git = (args) => execSync(args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const headSha = git('git rev-parse HEAD').trim()
// execSync 在 Windows 上可能吃掉消息末尾的换行，补回来，否则提交 sha 与本地不一致
let message = git('git cat-file commit HEAD').split('\n\n').slice(1).join('\n\n')
if (!message.endsWith('\n')) message += '\n'
const authorName = git('git log -1 --pretty=%an').trim()
const authorEmail = git('git log -1 --pretty=%ae').trim()
const authorDate = git('git log -1 --pretty=%aI').trim()
const committerName = git('git log -1 --pretty=%cn').trim()
const committerEmail = git('git log -1 --pretty=%ce').trim()
const committerDate = git('git log -1 --pretty=%cI').trim()
// 注意：execSync 走 cmd.exe，`HEAD^` 里的 ^ 会被 shell 吃掉，必须用 HEAD~1
const parentSha = git('git rev-parse HEAD~1').trim()

// core.quotepath=false：中文文件名不要转义成 \xxx，否则 cat-file 找不到路径
const files = git('git -c core.quotepath=false diff-tree --no-commit-id --name-only -r HEAD')
  .split('\n')
  .map((x) => x.trim())
  .filter(Boolean)

console.log(`提交 ${headSha.slice(0, 7)} · ${files.length} 个文件 · 父提交 ${parentSha.slice(0, 7)}`)

const refRes = await api('GET', `/repos/${REPO}/git/ref/heads/${branch}`)
const remoteSha = refRes.data.object.sha

if (remoteSha === headSha) {
  console.log('远程已是该提交，无需推送')
} else {
  const base = await api('GET', `/repos/${REPO}/git/commits/${remoteSha}`)
  const tree = []
  for (const file of files) {
    // 取 git 对象库里的内容（LF），与本地提交的树逐字节一致
    const content = execSync(`git cat-file blob ${headSha}:"${file}"`, { maxBuffer: 64 * 1024 * 1024 })
    const blob = await api('POST', `/repos/${REPO}/git/blobs`, {
      content: content.toString('base64'),
      encoding: 'base64'
    })
    if (!blob.ok) throw new Error(`blob ${file} 失败: ${JSON.stringify(blob.data).slice(0, 200)}`)
    tree.push({ path: file.replace(/\\/g, '/'), mode: '100644', type: 'blob', sha: blob.data.sha })
  }

  const newTree = await api('POST', `/repos/${REPO}/git/trees`, {
    base_tree: base.data.tree.sha,
    tree
  })
  if (remoteSha !== parentSha) {
    console.warn(`提示：远程 HEAD ${remoteSha.slice(0, 7)} 与本地父提交 ${parentSha.slice(0, 7)} 不同，将以本地父提交为准`)
  }
  const commit = await api('POST', `/repos/${REPO}/git/commits`, {
    message,
    tree: newTree.data.sha,
    parents: [parentSha],
    author: { name: authorName, email: authorEmail, date: authorDate },
    committer: { name: committerName, email: committerEmail, date: committerDate }
  })
  const patched = await api('PATCH', `/repos/${REPO}/git/refs/heads/${branch}`, {
    sha: commit.data.sha,
    force: true
  })
  if (!patched.ok) throw new Error(`更新分支失败: ${JSON.stringify(patched.data).slice(0, 200)}`)
  console.log('已推送:', commit.data.sha.slice(0, 7), '| 与本地一致:', commit.data.sha === headSha)
}

if (tagArg) {
  const md = fs.readFileSync('CHANGELOG.md', 'utf8')
  const m = md.match(new RegExp(`## ${tagArg.replace(/\./g, '\\.')}[\\s\\S]*?(?=\\n---\\n)`))
  const body = (m ? m[0] : md).slice(0, 6000)
  const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
  const listed = await api('GET', `/repos/${REPO}/releases?per_page=20`)
  const exist = listed.data.find((r) => r.tag_name === tagArg)
  if (exist) {
    const fix = await api('PATCH', `/repos/${REPO}/releases/${exist.id}`, {
      tag_name: tagArg,
      target_commitish: headSha,
      name: `${tagArg} · v${version}`,
      body,
      draft: false,
      prerelease: false
    })
    console.log('Release 已更新:', fix.data.html_url)
  } else {
    const rel = await api('POST', `/repos/${REPO}/releases`, {
      tag_name: tagArg,
      target_commitish: headSha,
      name: `${tagArg} · v${version}`,
      body,
      draft: false,
      prerelease: false
    })
    console.log('Release:', rel.data.html_url)
  }
}
