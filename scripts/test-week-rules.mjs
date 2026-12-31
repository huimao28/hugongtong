import assert from 'node:assert/strict'
import { isActive } from '../src/utils/course.ts'
import { parseWeekRules } from '../src/utils/weekRules.ts'

function assertRules(input, expected) {
  const got = parseWeekRules(input).map((r) => [r.from, r.to, r.parity ?? 'all'])
  assert.deepEqual(got, expected, `parseWeekRules(${JSON.stringify(input)})`)
}

// 常见格式（结果与以前一致）
assertRules('1-16周', [[1, 16, 'all']])
assertRules('1-16周(单)', [[1, 16, 'odd']])
assertRules('2-16周(双)', [[2, 16, 'even']])
assertRules('1-8周,10-16周', [
  [1, 8, 'all'],
  [10, 16, 'all'],
])
assertRules('5周', [[5, 5, 'all']])
assertRules('第1-16周', [[1, 16, 'all']])
assertRules('1-16周(单周)', [[1, 16, 'odd']])
assertRules('1-16周(实验)', [[1, 16, 'all']])
assertRules('1-16 (单)', [[1, 16, 'odd']])

// 单双周混合：以前整串套同一个单双周，另一种周次的课会丢
assertRules('1-8周(单),9-16周(双)', [
  [1, 8, 'odd'],
  [9, 16, 'even'],
])
assertRules('1-16周(单),2-16周(双)', [
  [1, 16, 'odd'],
  [2, 16, 'even'],
])
assertRules('1-8周,9-16周(单)', [
  [1, 8, 'all'],
  [9, 16, 'odd'],
])
assertRules('1-16周(单双)', [[1, 16, 'all']])

// 分隔符与区间符变体：以前只认半角逗号和 "-"
assertRules('1-8周;10-16周', [
  [1, 8, 'all'],
  [10, 16, 'all'],
])
assertRules('1-8周；10-16周', [
  [1, 8, 'all'],
  [10, 16, 'all'],
])
assertRules('1-8周 10-16周', [
  [1, 8, 'all'],
  [10, 16, 'all'],
])
assertRules('1-8周/10-16周', [
  [1, 8, 'all'],
  [10, 16, 'all'],
])
for (const sep of ['~', '～', '—', '–', '－', '至', '到']) {
  assertRules(`1${sep}16周`, [[1, 16, 'all']])
  assertRules(`2${sep}12周(双)`, [[2, 12, 'even']])
}

// 解析不出来时不再只兜底到 16 周
assertRules('', [[1, 20, 'all']])
assertRules('周', [[1, 20, 'all']])

// 枚举单周
assertRules('3周,5周,7周', [
  [3, 3, 'all'],
  [5, 5, 'all'],
  [7, 7, 'all'],
])

// isActive 行为
const oddEven = parseWeekRules('1-16周(单),2-16周(双)')
assert.equal(isActive(oddEven[0], 1), true)
assert.equal(isActive(oddEven[0], 2), false)
assert.equal(isActive(oddEven[1], 2), true)
assert.equal(isActive(oddEven[1], 3), false)
assert.equal(isActive(oddEven[0], 17), false)

const late = parseWeekRules('')
assert.equal(isActive(late[0], 18), true)
assert.equal(isActive(late[0], 21), false)

console.log('week-rules: all tests passed')
