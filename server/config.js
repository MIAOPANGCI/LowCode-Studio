import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import { DATA_DIR } from './db.js'

const CONFIG_FILE = path.join(DATA_DIR, 'server.json')

export const DEFAULT_SERVER = {
  host: '0.0.0.0',
  port: 3001,
  configured: false,
  updatedAt: ''
}

export function readServerConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return { ...DEFAULT_SERVER }
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
    return {
      ...DEFAULT_SERVER,
      ...raw,
      port: Number(raw.port) || DEFAULT_SERVER.port,
      host: raw.host || DEFAULT_SERVER.host
    }
  } catch (e) {
    console.warn('[config] 读取 server.json 失败，使用默认值：', e.message)
    return { ...DEFAULT_SERVER }
  }
}

export function writeServerConfig({ host, port }) {
  const next = {
    host: host || DEFAULT_SERVER.host,
    port: Number(port) || DEFAULT_SERVER.port,
    configured: true,
    updatedAt: new Date().toISOString()
  }
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true })
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8')
  return next
}

/** 本机可用的 IPv4 网卡地址（去掉回环） */
export function listInterfaces() {
  const out = []
  const nets = os.networkInterfaces()
  for (const [name, list] of Object.entries(nets)) {
    for (const n of list || []) {
      if (n.family !== 'IPv4' || n.internal) continue
      out.push({ name, address: n.address, netmask: n.netmask })
    }
  }
  return out
}

export function isLoopback(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '')
  return s === '127.0.0.1' || s === '::1'
}

/** 内网地址：10/8、172.16-31、192.168、169.254 */
export function isPrivateIp(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '')
  if (isLoopback(s)) return true
  if (/^10\./.test(s)) return true
  if (/^192\.168\./.test(s)) return true
  if (/^169\.254\./.test(s)) return true
  const m = s.match(/^172\.(\d+)\./)
  if (m) {
    const n = Number(m[1])
    return n >= 16 && n <= 31
  }
  return false
}

/** 端口是否可用（试监听一次再关掉） */
export function checkPort(host, port) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', (e) => resolve({ ok: false, message: e.code === 'EADDRINUSE' ? '端口已被占用' : e.message }))
    srv.once('listening', () => srv.close(() => resolve({ ok: true })))
    try {
      srv.listen({ host: host === '0.0.0.0' ? '0.0.0.0' : host, port }, () => {})
    } catch (e) {
      resolve({ ok: false, message: e.message })
    }
  })
}

/** 这个地址配置下，别人实际能用哪些 URL 访问 */
export function accessUrls(host, port) {
  if (host && host !== '0.0.0.0' && host !== '::') {
    return [`http://${host}:${port}`]
  }
  const urls = [`http://127.0.0.1:${port}`]
  for (const n of listInterfaces()) urls.push(`http://${n.address}:${port}`)
  return urls
}

/** 端口是否已被本机其他程序占用（不判断是不是自己） */
export async function portInUse(host, port) {
  const r = await checkPort(host, port)
  return !r.ok
}

/**
 * 首次启动的终端向导：先问清地址与端口，再让调用方启动服务。
 * 非交互环境（无 TTY）返回 null，交给网页版向导。
 */
export async function promptServerConfig() {
  const { createInterface } = await import('node:readline')
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY })
  rl.on('SIGINT', () => {
    console.log('\n已取消初始化，服务未启动。')
    process.exit(1)
  })

  // 用异步迭代器读行：管道输入时也不会因为「数据先到、question 后调用」而丢行
  const lines = rl[Symbol.asyncIterator]()
  let eof = false
  const ask = async (prompt, fallback) => {
    if (eof) return fallback
    process.stdout.write(prompt)
    const { value, done } = await lines.next()
    if (done) {
      eof = true
      process.stdout.write('\n')
      return fallback
    }
    const text = String(value ?? '').trim()
    return text || fallback
  }

  const interfaces = listInterfaces()
  const choices = [{ address: '0.0.0.0', label: '所有网卡（局域网可访问）' }].concat(
    interfaces.map((i) => ({ address: i.address, label: i.name }))
  )

  console.log('')
  console.log('  ┌──────────────────────────────────────────────┐')
  console.log('  │  LowCode Studio · 首次启动配置                │')
  console.log('  └──────────────────────────────────────────────┘')
  console.log('  服务尚未启动，先确定监听地址与端口。')
  console.log('')
  console.log('  监听地址：')
  choices.forEach((c, i) => {
    console.log(`    ${i + 1}) ${c.address.padEnd(16)} ${c.label}`)
  })

  let host = ''
  while (!host) {
    const ans = await ask('\n  选择序号或直接输入 IP [1]: ', '1')
    if (/^\d+$/.test(ans)) {
      const idx = Number(ans) - 1
      if (choices[idx]) host = choices[idx].address
    } else if (choices.some((c) => c.address === ans)) {
      host = ans
    }
    if (!host) console.log('  ✗ 这个地址不在本机网卡里，请重新输入。')
    if (eof) host = host || choices[0].address
  }

  let port = 0
  let suggest = 3001
  while (!port) {
    const ans = await ask(`  端口 [${suggest}]: `, String(suggest))
    const num = Number(ans)
    if (!Number.isInteger(num) || num < 1 || num > 65535) {
      if (eof) {
        port = suggest
        break
      }
      console.log('  ✗ 端口需在 1–65535 之间。')
      continue
    }
    const free = await checkPort(host, num)
    if (!free.ok) {
      if (eof) {
        port = num
        break
      }
      suggest = num + 1
      console.log(`  ✗ ${num} ${free.message}，换一个（比如 ${suggest}）。`)
      continue
    }
    port = num
  }

  rl.close()
  console.log('')
  console.log(`  ✓ 将监听 ${host}:${port}`)
  for (const u of accessUrls(host, port)) console.log(`    ${u}`)
  console.log('  已写入 data/server.json，下次启动不再询问。')
  console.log('')
  return { host, port }
}

export { CONFIG_FILE }
