import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  normalizeUpdateManifest,
  pickUpdateManifest,
} from '../src/utils/updateManifest.ts'

// 仓库里真实的 announcements/update.json 必须能解析出 stable
const file = JSON.parse(readFileSync(new URL('../announcements/update.json', import.meta.url), 'utf8'))
const stable = pickUpdateManifest(file, 'stable')
assert.ok(stable, 'update.json 应能解析出 stable')
assert.equal(stable.versionName, '1.1.2')
assert.equal(stable.versionCode, 60)
assert.match(stable.apkUrl, /^https:\/\/github\.com\/Hiroshi2233\/hugongtong\/releases\/download\//)
assert.match(stable.sha256, /^[0-9a-f]{64}$/)
assert.ok(stable.size > 0)
assert.equal(pickUpdateManifest(file, 'test'), null, '没有 test 字段时返回 null')

// 顶层直接是版本对象时当作 stable
const flat = normalizeUpdateManifest({
  versionCode: 40,
  versionName: '1.2.0',
  apkUrl: 'https://example.com/a.apk',
  publishedAt: '2027-01-01T00:00:00Z',
})
assert.deepEqual(flat, {
  versionCode: 40,
  versionName: '1.2.0',
  apkUrl: 'https://example.com/a.apk',
  sha256: '',
  size: 0,
  notes: '',
  force: false,
  publishedAt: Date.parse('2027-01-01T00:00:00Z'),
})
assert.equal(pickUpdateManifest({ ...flat }, 'stable')?.versionName, '1.2.0')
assert.equal(pickUpdateManifest({ ...flat }, 'test'), null)

// test 通道
const withTest = {
  schema: 1,
  stable: { versionCode: 40, versionName: '1.2.0', apkUrl: 'https://example.com/s.apk' },
  test: { versionCode: 55, versionName: '1.2.1-test.3', apkUrl: 'https://example.com/t.apk' },
}
assert.equal(pickUpdateManifest(withTest, 'stable')?.versionCode, 40)
assert.equal(pickUpdateManifest(withTest, 'test')?.versionCode, 55)
assert.equal(pickUpdateManifest(withTest, 'test')?.versionName, '1.2.1-test.3')

// 字段清洗
const cleaned = normalizeUpdateManifest({
  versionCode: '41',
  versionName: ' 1.2.1 ',
  apkUrl: ' https://example.com/a.apk ',
  sha256: 'SHA256:' + 'A'.repeat(64),
  size: '12345',
  notes: '说明',
  force: true,
  publishedAt: 1798273904, // 秒级时间戳
  altUrls: ['https://mirror.example.com/a.apk', 'ftp://bad', 123, '/relative.apk'],
})
assert.deepEqual(cleaned, {
  versionCode: 41,
  versionName: '1.2.1',
  apkUrl: 'https://example.com/a.apk',
  sha256: 'a'.repeat(64),
  size: 12345,
  notes: '说明',
  force: true,
  publishedAt: 1798273904000,
  altUrls: ['https://mirror.example.com/a.apk'],
})

// 非法输入
assert.equal(normalizeUpdateManifest(null), null)
assert.equal(normalizeUpdateManifest('x'), null)
assert.equal(normalizeUpdateManifest([]), null)
assert.equal(normalizeUpdateManifest({ versionName: '1.0.0' }), null, '缺少 apkUrl')
assert.equal(normalizeUpdateManifest({ versionName: '1.0.0', apkUrl: '/relative.apk' }), null, '相对地址无效')
assert.equal(normalizeUpdateManifest({ apkUrl: 'https://example.com/a.apk' }), null, '缺少 versionName')
assert.equal(normalizeUpdateManifest({ versionCode: 0, versionName: '1.0.0', apkUrl: 'https://e.com/a.apk' })?.versionCode, 0)
assert.equal(
  normalizeUpdateManifest({ versionName: '1.0.0', apkUrl: 'https://e.com/a.apk', sha256: 'not-a-hash' })?.sha256,
  '',
  '非法 sha256 置空而不是保留错误值',
)
assert.equal(pickUpdateManifest({ schema: 1 }, 'stable'), null)
assert.equal(pickUpdateManifest({ stable: 'bad' }, 'stable'), null)
assert.equal(pickUpdateManifest(null, 'test'), null)

console.log('update manifest tests passed')
