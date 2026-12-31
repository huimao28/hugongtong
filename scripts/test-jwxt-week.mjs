import assert from 'node:assert/strict'
import { extractCurrentWeekFromHtml } from '../src/utils/jwxtWeek.ts'
import { buildTimetableScript } from '../src/services/jwxtScripts.ts'

// 隐藏字段 dqzc
assert.equal(
  extractCurrentWeekFromHtml('<input type="hidden" id="dqzc" value="12">'),
  12,
)
assert.equal(
  extractCurrentWeekFromHtml('<input value="7" name="dqzc" type="hidden">'),
  7,
)
// 隐藏字段 zc
assert.equal(extractCurrentWeekFromHtml('<input id="zc" value="9">'), 9)
// 周次下拉框 selected 选项
assert.equal(
  extractCurrentWeekFromHtml(
    '<select id="zc"><option value="1">第1周</option><option value="10" selected="selected">第10周</option></select>',
  ),
  10,
)
assert.equal(
  extractCurrentWeekFromHtml(
    '<select name="kbzc" id="kbzc">\n<option value="3" selected>第3周</option>\n</select>',
  ),
  3,
)
// 内联脚本里的 dqzc 变量 / 参数
assert.equal(
  extractCurrentWeekFromHtml('<script>var dqzc = "15";</script>'),
  15,
)
assert.equal(
  extractCurrentWeekFromHtml('<script>window.kb = { dqzc: 4 };</script>'),
  4,
)
assert.equal(extractCurrentWeekFromHtml('href="/kbcx/xs?zc=6&gnmkdm=N2151"'), 6)
// 文本提示
assert.equal(extractCurrentWeekFromHtml('<div>当前周：第 11 周</div>'), 11)
assert.equal(extractCurrentWeekFromHtml('<p>本周(8)课表</p>'), 8)
// 高亮按钮
assert.equal(
  extractCurrentWeekFromHtml(
    '<div class="week-bar"><a href="#">第9周</a><a class="active" href="#">第10周</a></div>',
  ),
  10,
)
// 找不到 / 超出范围 → null
assert.equal(extractCurrentWeekFromHtml(''), null)
assert.equal(extractCurrentWeekFromHtml('<html><body>课表</body></html>'), null)
assert.equal(extractCurrentWeekFromHtml('<input id="dqzc" value="0">'), null)
assert.equal(extractCurrentWeekFromHtml('<input id="dqzc" value="99">'), null)
// 不把 xnm / xqm 当成周次
assert.equal(
  extractCurrentWeekFromHtml(
    '<select id="xnm"><option value="2025" selected>2025</option></select>\n<select id="xqm"><option value="3" selected>1</option></select>',
  ),
  null,
)

// 注入脚本语法合法，包含当前周探测
const script = buildTimetableScript('http://219.138.200.19/jwglxt/xtgl/login_slogin.html', {
  xnm: '2025',
  xqm: '3',
})
assert.doesNotThrow(() => new Function(script))
assert.ok(script.includes('pickZcDoc'))
assert.ok(script.includes('probeZcByIframe'))
assert.ok(script.includes('zc:'))

console.log('jwxt-week: all tests passed')
