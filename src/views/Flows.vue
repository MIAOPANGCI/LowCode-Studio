<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">自动化流程</h1>
        <p class="page-desc">当数据发生变化（或按计划）时，自动更新字段、执行脚本、调用接口或发出通知。</p>
      </div>
      <el-button type="primary" @click="openEditor(null)">
        <el-icon style="margin-right: 4px"><Plus /></el-icon>新建流程
      </el-button>
    </div>

    <div class="flow-grid">
      <div v-for="f in flows" :key="f.id" class="card flow-card">
        <div class="row" style="justify-content: space-between; align-items: flex-start">
          <div class="row" style="gap: 9px">
            <div class="flow-icon"><el-icon><MagicStick /></el-icon></div>
            <div>
              <div style="font-weight: 650">{{ f.name }}</div>
              <div class="tiny muted mono">{{ f.collection_name }} · {{ eventLabel(f) }}</div>
            </div>
          </div>
          <el-switch :model-value="f.enabled" size="small" @change="(v) => toggle(f, v)" />
        </div>

        <div class="flow-body">
          <div class="tiny" style="color: var(--text-2); line-height: 1.7">
            <b>触发：</b>{{ triggerText(f) }}
          </div>
          <div class="tiny" style="color: var(--text-2); line-height: 1.7; margin-top: 4px">
            <b>动作：</b>{{ (f.actions || []).map((a) => actionSummary(a)).join(' → ') || '未配置' }}
          </div>
        </div>

        <div class="flow-foot">
          <span class="tiny muted">上次运行：{{ f.last_run || '从未' }}</span>
          <div class="row" style="gap: 4px">
            <el-button link size="small" @click="openLogs(f)">日志</el-button>
            <el-button link size="small" @click="openEditor(f)">编辑</el-button>
            <el-button link type="primary" size="small" @click="runNow(f)">测试运行</el-button>
            <el-button link type="danger" size="small" @click="remove(f)">删除</el-button>
          </div>
        </div>
      </div>

      <div v-if="!flows.length" class="card" style="padding: 40px; grid-column: span 2">
        <el-empty description="还没有自动化流程" :image-size="80">
          <el-button type="primary" @click="openEditor(null)">创建第一个流程</el-button>
        </el-empty>
      </div>
    </div>

    <!-- 编辑 -->
    <el-dialog v-model="dlg" :title="editing ? '编辑流程' : '新建流程'" width="720px" destroy-on-close>
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="流程名称" required>
            <el-input v-model="form.name" placeholder="例如：大额合同自动升级客户" />
          </el-form-item>
          <el-form-item label="绑定数据表" required>
            <el-select v-model="form.collection_name" style="width: 100%" @change="loadFields">
              <el-option v-for="c in collections" :key="c.name" :label="`${c.title}（${c.name}）`" :value="c.name" />
            </el-select>
          </el-form-item>
        </div>

        <el-form-item label="触发时机">
          <el-select v-model="form.event" style="width: 260px">
            <el-option label="记录创建后" value="created" />
            <el-option label="记录更新后" value="updated" />
            <el-option label="记录删除后" value="deleted" />
            <el-option label="按计划定时执行" value="schedule" />
            <el-option label="时间字段到达（定时检查）" value="timeReached" />
          </el-select>
          <div v-if="form.event === 'timeReached'" class="col" style="gap: 8px; margin-top: 10px">
            <div class="tiny muted">
              每隔一段时间扫一次数据表，把「某个时间字段已经到点」且还没触发过的记录跑一遍，每条记录只触发一次。
            </div>
            <div class="row" style="gap: 8px; flex-wrap: wrap; align-items: center">
              <el-select
                v-model="form.condition.timeField"
                size="small"
                clearable
                placeholder="选择时间字段"
                style="width: 170px"
              >
                <el-option v-for="f in dateFields" :key="f.name" :label="f.title" :value="f.name" />
              </el-select>
              <el-select v-model="form.condition.timeOp" size="small" style="width: 190px">
                <el-option label="早于或等于当前时间（已到期）" value="beforeNow" />
                <el-option label="晚于或等于当前时间（还没到）" value="afterNow" />
                <el-option label="早于或等于今天" value="beforeNowDay" />
                <el-option label="晚于或等于今天" value="afterNowDay" />
              </el-select>
            </div>
            <div class="row" style="gap: 8px">
              <span class="tiny muted">每</span>
              <el-input-number v-model="form.schedule_minutes" :min="1" :max="1440" size="small" controls-position="right" style="width: 110px" />
              <span class="tiny muted">分钟检查一次</span>
              <span v-if="form.last_scan_at" class="tiny muted">· 上次检查 {{ form.last_scan_at.slice(11, 19) }}</span>
            </div>
            <div v-if="!form.condition.timeField" class="tiny" style="color: var(--el-color-warning)">
              请选择要检查的时间字段，否则流程不会触发。
            </div>
          </div>
          <div v-if="form.event === 'schedule'" class="row" style="gap: 8px; margin-top: 10px">
            <span class="tiny muted">每</span>
            <el-input-number v-model="form.schedule_minutes" :min="1" :max="1440" size="small" controls-position="right" style="width: 110px" />
            <span class="tiny muted">分钟执行一次</span>
          </div>
        </el-form-item>

        <el-divider content-position="left"><span class="tiny">触发条件（可选）</span></el-divider>
        <div class="cond-box">
          <div class="row" style="justify-content: space-between; margin-bottom: 8px">
            <el-radio-group v-model="form.condition.logic" size="small">
              <el-radio-button value="and">满足全部</el-radio-button>
              <el-radio-button value="or">满足任一</el-radio-button>
            </el-radio-group>
            <el-button size="small" @click="addCondition"><el-icon><Plus /></el-icon> 添加条件</el-button>
          </div>
          <div v-for="(c, i) in form.condition.conditions" :key="i" class="row" style="gap: 6px; margin-bottom: 8px">
            <el-select
              :model-value="c.collection || c.viaMode ? 'related' : 'self'"
              size="small"
              style="width: 86px"
              @update:model-value="(m) => setCondSource(c, m)"
            >
              <el-option label="本表" value="self" />
              <el-option label="关联表" value="related" />
            </el-select>
            <el-select
              v-if="c.collection || c.viaMode"
              :model-value="c.via"
              size="small"
              placeholder="经哪个关联字段"
              style="width: 150px"
              @update:model-value="(n) => setCondVia(c, n)"
            >
              <el-option
                v-for="f in relationFields"
                :key="f.name"
                :label="`${f.title} → ${f.relation_target}`"
                :value="f.name"
              />
            </el-select>
            <el-select v-model="c.field" size="small" placeholder="字段" style="width: 130px">
              <el-option v-for="f in condFields(c)" :key="f.name" :label="f.title" :value="f.name" />
            </el-select>
            <el-select v-model="c.op" size="small" style="width: 132px">
              <el-option v-for="o in OPERATORS" :key="o.value" :label="o.label" :value="o.value" />
            </el-select>
            <template v-if="!flowNoValue(c.op)">
              <template v-if="isCondDate(c)">
                <el-select
                  :model-value="isDynamicTime(c.value) ? 'dynamic' : 'fixed'"
                  size="small"
                  style="width: 104px"
                  @update:model-value="(m) => setCondTimeMode(c, m)"
                >
                  <el-option label="固定日期" value="fixed" />
                  <el-option label="动态时间" value="dynamic" />
                </el-select>
                <el-select v-if="isDynamicTime(c.value)" v-model="c.value" size="small" style="flex: 1">
                  <el-option v-for="o in DYNAMIC_DATE_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
                <el-date-picker
                  v-else
                  v-model="c.value"
                  type="date"
                  value-format="YYYY-MM-DD"
                  size="small"
                  placeholder="选择日期"
                  style="flex: 1"
                />
              </template>
              <el-select
                v-else-if="isCondOption(c)"
                v-model="c.value"
                size="small"
                clearable
                placeholder="选择值"
                style="flex: 1"
              >
                <el-option v-for="o in condOptions(c)" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
              <el-select v-else-if="isCondBool(c)" v-model="c.value" size="small" style="flex: 1">
                <el-option label="是" :value="true" />
                <el-option label="否" :value="false" />
              </el-select>
              <el-input v-else v-model="c.value" size="small" placeholder="值" style="flex: 1" />
            </template>
            <span v-else class="grow" />
            <el-button link type="danger" size="small" @click="form.condition.conditions.splice(i, 1)">
              <el-icon><Close /></el-icon>
            </el-button>
          </div>
          <div v-if="!form.condition.conditions.length" class="tiny muted">
            不填表示该表任何变化都触发。示例：合同金额 大于等于 500000。
          </div>
          <div v-else class="tiny muted">
            日期类字段可以切换成「动态时间」，例如「签订日期 早于 30 天前」，规则会一直跟着今天走。
          </div>
        </div>

        <el-divider content-position="left"><span class="tiny">执行动作</span></el-divider>
        <div v-for="(a, i) in form.actions" :key="i" class="action-box">
          <div class="row" style="justify-content: space-between; margin-bottom: 8px">
            <el-select v-model="a.type" size="small" style="width: 170px">
              <el-option label="更新本记录字段" value="update" />
              <el-option label="更新关联表字段" value="updateRelated" />
              <el-option label="执行脚本" value="script" />
              <el-option label="调用外部接口" value="request" />
              <el-option label="发出通知" value="notify" />
            </el-select>
            <el-button link type="danger" size="small" @click="form.actions.splice(i, 1)">
              <el-icon><Delete /></el-icon>
            </el-button>
          </div>

          <!-- 更新字段：按目标字段类型给编辑器，不用记格式 -->
          <div v-if="a.type === 'update'" class="col" style="gap: 8px">
            <div class="row" style="gap: 8px; flex-wrap: wrap">
              <el-select
                v-model="a.field"
                size="small"
                placeholder="要修改哪个字段"
                style="width: 180px"
                @change="() => { a.value = '' }"
              >
                <el-option
                  v-for="f in fields.filter((x) => !['image', 'file', 'json'].includes(x.type))"
                  :key="f.name"
                  :label="f.title"
                  :value="f.name"
                />
              </el-select>
              <el-radio-group v-model="a.valueMode" size="small">
                <el-radio-button value="fixed">填入固定值</el-radio-button>
                <el-radio-button value="field">取触发记录的字段</el-radio-button>
              </el-radio-group>
            </div>

            <template v-if="a.valueMode === 'field'">
              <el-select v-model="a.value" size="small" placeholder="取哪个字段的值" style="width: 240px">
                <el-option v-for="f in fields" :key="f.name" :label="f.title" :value="`{{${f.name}}}`" />
              </el-select>
              <div class="tiny muted">执行时会把该字段的值写入上面选中的字段</div>
            </template>

            <template v-else>
              <el-select
                v-if="isOptionField(a)"
                v-model="a.value"
                size="small"
                clearable
                placeholder="选择一个选项"
                style="width: 240px"
              >
                <el-option v-for="o in optionsOf(a)" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
              <el-switch v-else-if="isBoolField(a)" v-model="a.value" active-text="是" inactive-text="否" />
              <el-date-picker
                v-else-if="isDateField(a)"
                v-model="a.value"
                :type="dateTypeOf(a)"
                :value-format="dateTypeOf(a) === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss'"
                size="small"
                placeholder="选择时间"
                style="width: 240px"
              />
              <el-input-number
                v-else-if="isNumField(a)"
                v-model="a.value"
                size="small"
                :min="numRuleOf(a).min"
                :max="numRuleOf(a).max"
                :precision="numRuleOf(a).precision"
                :step="numRuleOf(a).step"
                controls-position="right"
                placeholder="填写数字"
                style="width: 240px"
              />
              <el-input v-else v-model="a.value" size="small" placeholder="填写内容" style="width: 300px" />
              <div class="tiny muted">{{ numHintOf(a) }}</div>
            </template>
          </div>

          <!-- 更新关联表 -->
          <div v-else-if="a.type === 'updateRelated'" class="col" style="gap: 8px">
            <div class="row" style="gap: 8px">
              <el-select
                v-model="a.localField"
                size="small"
                placeholder="本记录的关联字段"
                style="width: 190px"
                @change="(v) => onRelatedLocalChange(a, v)"
              >
                <el-option
                  v-for="f in relationFields"
                  :key="f.name"
                  :label="`${f.title} → ${f.relation_target}`"
                  :value="f.name"
                />
              </el-select>
              <span v-if="!relationFields.length" class="tiny" style="color: var(--el-color-warning)">
                当前表没有关联字段
              </span>
              <el-select v-model="a.collection" size="small" placeholder="目标表" style="width: 170px" @change="loadRelated">
                <el-option v-for="c in collections" :key="c.name" :label="c.title" :value="c.name" />
              </el-select>
            </div>
            <div class="row" style="gap: 8px">
              <el-select v-model="a.field" size="small" placeholder="要修改的字段" style="width: 190px">
                <el-option
                  v-for="f in (relatedFields[a.collection] || []).filter((x) => !['created_at', 'created_by', 'updated_at', 'updated_by', 'lookup'].includes(x.type))"
                  :key="f.name"
                  :label="f.title"
                  :value="f.name"
                />
              </el-select>
              <el-input v-model="a.value" size="small" placeholder="新值，可用 {{字段名}} 引用触发记录" style="flex: 1" />
            </div>
            <div class="tiny muted">执行时会用触发记录里该关联字段的值去定位目标记录，再改它的字段。</div>
          </div>

          <!-- 执行脚本 -->
          <div v-else-if="a.type === 'script'" class="col">
            <el-input
              v-model="a.code"
              type="textarea"
              :rows="6"
              class="code-area"
              placeholder="// 可用 record（触发记录）、db.update / db.insert / message()&#10;// 例：await db.update('customer', record.customer_id, { level: 'A' })"
            />
            <div class="row" style="justify-content: space-between; margin-top: 6px">
              <span class="tiny muted">脚本里请使用 await，例如 await db.update(...)</span>
              <el-button link type="primary" size="small" @click="insertSample(a)">插入示例</el-button>
            </div>
          </div>

          <!-- 调用外部接口 -->
          <div v-else-if="a.type === 'request'" class="col" style="gap: 8px">
            <div class="row" style="gap: 8px">
              <el-select v-model="a.method" size="small" style="width: 100px">
                <el-option label="POST" value="POST" />
                <el-option label="GET" value="GET" />
              </el-select>
              <el-input v-model="a.url" size="small" placeholder="https://example.com/webhook" style="flex: 1" class="mono" />
            </div>
            <div class="tiny muted">
              系统会把触发记录以 JSON 发到该地址：<code class="mono">{ record: {...}, collection: "{{ form.collection_name }}" }</code>。
              适合对接企业微信机器人、钉钉、自建接口；返回值只写入执行日志，可用于排查。
            </div>
          </div>

          <!-- 通知 -->
          <div v-else class="col" style="gap: 8px">
            <div class="row" style="gap: 6px; align-items: flex-start">
              <el-input
                v-model="a.message"
                size="small"
                class="grow"
                type="textarea"
                :rows="2"
                placeholder="例如：合同「{{title}}」金额 {{amount}} 已创建，请及时审批"
              />
              <div class="col" style="gap: 4px; flex: 0 0 150px">
                <el-select
                  :model-value="''"
                  size="small"
                  filterable
                  placeholder="+ 插入字段"
                  @update:model-value="(n) => insertToken(a, n)"
                >
                  <el-option-group
                    v-for="g in notifyFieldGroups"
                    :key="g.name"
                    :label="g.name"
                  >
                    <el-option v-for="f in g.items" :key="f.name" :label="f.title" :value="f.name">
                      <span>{{ f.title }}</span>
                      <span class="tiny muted mono" style="float: right">{{ f.name }}</span>
                    </el-option>
                  </el-option-group>
                </el-select>
                <div class="row" style="gap: 4px; flex-wrap: wrap">
                  <el-button
                    v-for="t in NOTIFY_TOKENS"
                    :key="t.value"
                    size="small"
                    text
                    @click="insertRaw(a, t.value)"
                  >{{ t.label }}</el-button>
                </div>
              </div>
            </div>
            <div class="tiny muted">
              通知会写进本流程的执行日志（在「日志」里查看），模板里可以用 <code class="mono">{{字段名}}</code> 取触发记录的值。
              需要发到微信/钉钉时，请改用「调用外部接口」。
            </div>
          </div>
        </div>
        <el-button size="small" @click="addAction"><el-icon><Plus /></el-icon> 添加动作</el-button>
      </el-form>

      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存流程</el-button>
      </template>
    </el-dialog>

    <!-- 日志 -->
    <el-drawer v-model="logDlg" :title="`执行日志 · ${logFlow?.name || ''}`" size="520px">
      <el-timeline v-if="logs.length">
        <el-timeline-item
          v-for="l in logs"
          :key="l.id"
          :timestamp="l.created_at"
          :type="l.status === 'success' ? 'success' : 'danger'"
        >
          <div class="tiny" style="font-weight: 550">{{ l.flow_name }}</div>
          <div class="tiny" style="color: var(--text-2); margin-top: 3px; white-space: pre-wrap">{{ l.message }}</div>
        </el-timeline-item>
      </el-timeline>
      <el-empty v-else description="暂无执行记录" :image-size="70" />
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import { OPERATORS, NO_VALUE_OPS } from '../utils/rules.js'

/* 流程条件额外支持「与当前时间比较」，供时间字段触发使用 */
/* 时间比较（触发时机专用，不再出现在条件行里） */
const TIME_OPS = new Set(['beforeNow', 'afterNow', 'beforeNowDay', 'afterNowDay'])
const TIME_OP_LABEL = {
  beforeNow: '早于或等于当前时间',
  afterNow: '晚于或等于当前时间',
  beforeNowDay: '早于或等于今天',
  afterNowDay: '晚于或等于今天'
}
const FLOW_NO_VALUE = new Set([...NO_VALUE_OPS, ...TIME_OPS])
const flowNoValue = (op) => FLOW_NO_VALUE.has(op)
import { DYNAMIC_DATE_OPTIONS, isDynamicTime } from '../utils/dateExpr.js'

const flows = ref([])
const collections = ref([])
const fields = ref([])
const logs = ref([])
const logDlg = ref(false)
const logFlow = ref(null)
const dlg = ref(false)
const editing = ref(null)
const saving = ref(false)

const blankForm = () => ({
  name: '',
  collection_name: '',
  event: 'created',
  schedule_minutes: 60,
  enabled: true,
  condition: { logic: 'and', conditions: [] },
  actions: []
})
const form = reactive(blankForm())

const actionLabel = (t) =>
  ({ update: '更新字段', updateRelated: '更新关联表', script: '执行脚本', request: '调用接口', notify: '发出通知' })[t] || t

const collectionTitle = (name) => collections.value.find((c) => c.name === name)?.title || name
const eventLabel = (f) =>
  f.event === 'schedule'
    ? `每 ${f.schedule_minutes} 分钟`
    : f.event === 'timeReached'
      ? `每 ${f.schedule_minutes || 5} 分钟检查时间字段`
      : { created: '创建后', updated: '更新后', deleted: '删除后' }[f.event] || f.event

function actionSummary(a) {
  if (a.type === 'updateRelated') {
    return `${actionLabel(a.type)} ${collectionTitle(a.collection)}.${a.field}`
  }
  if (a.type === 'update') return `${actionLabel(a.type)} ${a.field || ''}`.trim()
  return actionLabel(a.type)
}

function fieldTitleOf(name, flow) {
  const hit = (flow?.condition?.conditions || []).find((c) => c.field === name && c.title)
  return hit?.title || name
}

function triggerText(f) {
  const base =
    f.event === 'schedule'
      ? `每 ${f.schedule_minutes} 分钟`
      : f.event === 'timeReached'
        ? `每 ${f.schedule_minutes || 5} 分钟检查${
            f.condition?.timeField
              ? `「${f.condition.timeFieldTitle || f.condition.timeField}」${TIME_OP_LABEL[f.condition.timeOp] || ''}`
              : '时间字段'
          }`
        : `当「${f.collection_name}」记录${{ created: '创建', updated: '更新', deleted: '删除' }[f.event] || f.event}后`
  const conds = (f.condition?.conditions || []).filter((c) => c.field)
  if (!conds.length) return base
  const text = conds
    .map((c) => {
      const src = c.collection ? `${collectionTitle(c.collection)}.` : ''
      return `${src}${c.title || c.field} ${OPERATORS.find((o) => o.value === c.op)?.label || c.op}${
        flowNoValue(c.op) ? '' : ' ' + (c.value ?? '')
      }`
    })
    .join(f.condition.logic === 'or' ? ' 或 ' : ' 且 ')
  return `${base}，且 ${text}`
}

async function load() {
  flows.value = await api.flows()
}

async function loadFields() {
  fields.value = form.collection_name ? await api.flowFields(form.collection_name) : []
}

async function openEditor(f) {
  editing.value = f
  if (f) {
    Object.assign(form, {
      name: f.name,
      collection_name: f.collection_name,
      event: f.event,
      schedule_minutes: f.schedule_minutes || 60,
      enabled: f.enabled,
      condition: (() => {
        const raw = f.condition || {}
        const conds = (raw.conditions || []).map((c) => {
          const next = { ...c }
          if (!next.collection) {
            delete next.via
            delete next.viaMode
          }
          return next
        })
        // 旧数据：时间比较写在条件里 → 提升到触发配置
        const legacy = conds.find((c) => TIME_OPS.has(c.op) && c.field)
        const timeField = raw.timeField || legacy?.field || ''
        const timeOp = raw.timeOp || legacy?.op || 'beforeNowDay'
        return {
          logic: raw.logic || 'and',
          conditions: conds.filter((c) => !TIME_OPS.has(c.op)),
          timeField,
          timeOp
        }
      })(),
      actions: (f.actions || []).map((a) => ({ ...a }))
    })
  } else {
    Object.assign(form, blankForm())
    form.collection_name = collections.value[0]?.name || ''
  }
  await loadFields()
  // 回填时把用到的关联表的字段也预加载进来，否则「字段」下拉是空的
  const needed = new Set()
  for (const c of form.condition?.conditions || []) if (c.collection) needed.add(c.collection)
  for (const a of form.actions || []) if (a.type === 'updateRelated' && a.collection) needed.add(a.collection)
  await Promise.all([...needed].map((n) => loadRelated(n)))
  dlg.value = true
}

function addCondition() {
  form.condition.conditions.push({ field: '', op: 'eq', value: '' })
}

const relationFields = computed(() => fields.value.filter((f) => f.type === 'relation' && f.relation_target))

/** 可作为触发时间字段：日期 / 日期时间 */
const dateFields = computed(() => fields.value.filter((f) => ['date', 'datetime'].includes(f.type)))

/* 通知模板：按类型分组插入字段，避免手敲 {{字段名}} */
const NOTIFY_TOKENS = [
  { label: '今天', value: '{{today}}' },
  { label: '当前时间', value: '{{now}}' }
]

const notifyFieldGroups = computed(() => {
  const groupOf = (t) =>
    ['string', 'text', 'richtext', 'phone', 'email', 'url', 'location'].includes(t)
      ? '文本'
      : ['number', 'integer', 'money', 'percent', 'progress', 'duration', 'rating'].includes(t)
        ? '数值'
        : ['date', 'datetime'].includes(t)
          ? '日期时间'
          : ['select', 'multiselect', 'boolean'].includes(t)
            ? '选项'
            : ['relation', 'lookup', 'auto_number', 'user', 'users'].includes(t)
              ? '关联与自动'
              : '其他'
  const map = new Map()
  for (const f of fields.value) {
    const k = groupOf(f.type)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(f)
  }
  return [...map.entries()].map(([name, items]) => ({ name, items }))
})

function insertRaw(action, text) {
  action.message = `${action.message || ''}${text}`
}

function insertToken(action, name) {
  if (name) insertRaw(action, `{{${name}}}`)
}
const relatedFields = ref({})

async function loadRelated(name) {
  if (!name || relatedFields.value[name]) return relatedFields.value[name] || []
  try {
    relatedFields.value[name] = await api.flowFields(name)
  } catch {
    relatedFields.value[name] = []
  }
  return relatedFields.value[name]
}

const condFields = (c) => (c.collection ? relatedFields.value[c.collection] || [] : fields.value)

function setCondSource(c, mode) {
  if (mode === 'self') {
    c.collection = ''
    c.via = ''
    c.viaMode = false
    c.field = ''
  } else {
    if (!relationFields.value.length) {
      ElMessage.warning(
        `「${collectionTitle(form.collection_name)}」还没有关联字段，先把某个字段类型设为「关联记录」，才能按关联表判断`
      )
      return
    }
    c.viaMode = true
    c.collection = ''
    c.via = ''
    c.field = ''
  }
}

async function setCondVia(c, name) {
  const f = relationFields.value.find((x) => x.name === name)
  c.via = name
  c.collection = f?.relation_target || ''
  c.field = ''
  c.value = ''
  if (c.collection) await loadRelated(c.collection)
}

function onRelatedLocalChange(a, name) {
  const f = relationFields.value.find((x) => x.name === name)
  if (f?.relation_target) {
    a.collection = f.relation_target
    a.field = ''
    loadRelated(f.relation_target)
  }
}

const condField = (c) => fields.value.find((f) => f.name === c.field)
const isCondDate = (c) => ['date', 'datetime'].includes(condField(c)?.type)
const isCondOption = (c) => ['select', 'multiselect'].includes(condField(c)?.type)
const isCondBool = (c) => condField(c)?.type === 'boolean'
const condOptions = (c) => condField(c)?.options || []

function setCondTimeMode(c, mode) {
  c.value = mode === 'dynamic' ? '{{today}}' : ''
}

function addAction() {
  form.actions.push({ type: 'update', field: '', value: '', valueMode: 'fixed' })
}

const fieldOf = (a) => fields.value.find((f) => f.name === a.field)
const isOptionField = (a) => ['select', 'multiselect'].includes(fieldOf(a)?.type)
const isBoolField = (a) => fieldOf(a)?.type === 'boolean'
const isDateField = (a) => ['date', 'datetime'].includes(fieldOf(a)?.type)
const isNumField = (a) => ['number', 'money', 'percent', 'integer', 'rating', 'progress'].includes(fieldOf(a)?.type)

/** 按字段类型给出数值输入的取值范围，避免把 5 星评分成 20 */
function numRuleOf(a) {
  const f = fieldOf(a)
  const cfg = f?.config || {}
  const p = Number.isInteger(Number(cfg.precision)) ? Number(cfg.precision) : null
  if (!f) return { min: undefined, max: undefined, precision: p ?? 0, step: 1 }
  if (f.type === 'rating') {
    const max = Math.min(Math.max(Number(cfg.max) || 5, 1), 10)
    return { min: 0, max, precision: 0, step: 1 }
  }
  if (f.type === 'progress') return { min: 0, max: 100, precision: 0, step: 5 }
  if (f.type === 'integer') return { min: undefined, max: undefined, precision: 0, step: 1 }
  return { min: undefined, max: undefined, precision: p ?? 0, step: p ? Math.pow(10, -p) : 1 }
}

function numHintOf(a) {
  if (!isNumField(a)) return '这里填的值会直接写入该字段'
  const f = fieldOf(a)
  const r = numRuleOf(a)
  if (f?.type === 'rating') return `「${f.title}」最多 ${r.max} 星（字段配置里可改），这里填 0-${r.max}`
  if (f?.type === 'progress') return '进度填 0-100，超过会被拒绝'
  if (f?.type === 'percent') return '百分比填数字，例如 95 表示 95%'
  return '这里填的值会直接写入该字段'
}
const optionsOf = (a) => fieldOf(a)?.options || []
const dateTypeOf = (a) => (fieldOf(a)?.type === 'datetime' ? 'datetime' : 'date')

function insertSample(a) {
  a.code = `// 触发记录：record.id / record.字段名
await db.update('${form.collection_name}', record.id, { 字段标识: '新值' })
message('已完成自动化处理')`
}

async function save() {
  if (!form.name.trim()) return ElMessage.warning('请填写流程名称')
  if (!form.collection_name) return ElMessage.warning('请选择数据表')
  if (form.event === 'timeReached') {
    if (!form.condition.timeField) return ElMessage.warning('请选择要检查的时间字段')
    if (!form.condition.timeOp) form.condition.timeOp = 'beforeNowDay'
    form.condition.timeFieldTitle =
      fields.value.find((f) => f.name === form.condition.timeField)?.title || form.condition.timeField
    // 时间比较只保留在触发配置里，条件里不再重复
    form.condition.conditions = (form.condition.conditions || []).filter((c) => !TIME_OPS.has(c.op))
  }
  // 数值类动作值按字段范围检查，避免到执行时才报错
  for (const a of form.actions || []) {
    if (a.type !== 'update' || a.valueMode === 'field') continue
    const f = fieldOf(a)
    if (!f || !isNumField({ field: f.name })) continue
    const r = numRuleOf({ field: f.name })
    const v = Number(a.value)
    if (a.value !== '' && a.value !== null && a.value !== undefined && Number.isFinite(v)) {
      if (r.min !== undefined && v < r.min) return ElMessage.warning(`「${f.title}」不能小于 ${r.min}`)
      if (r.max !== undefined && v > r.max) return ElMessage.warning(`「${f.title}」不能大于 ${r.max}`)
    }
  }
  if (form.event === 'timeReached') form.schedule_minutes = Number(form.schedule_minutes) || 5
  saving.value = true
  try {
    const payload = JSON.parse(JSON.stringify(form))
    // 本表条件不保留 via / viaMode，避免刷新后又冒出「经哪个关联字段」
    payload.condition.conditions = (payload.condition.conditions || []).map((c) => {
      if (!c.collection) {
        delete c.via
        delete c.viaMode
      }
      return c
    })
    payload.condition.conditions = (payload.condition.conditions || []).map((c) => {
      const f = fields.value.find((x) => x.name === c.field)
      return f ? { ...c, title: f.title } : c
    })
    if (editing.value) await api.updateFlow(editing.value.id, payload)
    else await api.createFlow(payload)
    ElMessage.success('流程已保存')
    dlg.value = false
    await load()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    saving.value = false
  }
}

async function toggle(f, v) {
  try {
    await api.updateFlow(f.id, { ...f, enabled: v })
    f.enabled = v
    ElMessage.success(v ? '已启用' : '已停用')
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function scanNow(f) {
  try {
    const res = await api.scanFlow(f.id)
    res.affected ? ElMessage.success(res.message) : ElMessage.info(res.message)
    await load()
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function runNow(f) {
  try {
    const res = await api.runFlow(f.id, {})
    res.skipped ? ElMessage.warning(res.message) : res.ok ? ElMessage.success(res.message) : ElMessage.error(res.message)
    await load()
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function remove(f) {
  try {
    await ElMessageBox.confirm(`删除流程「${f.name}」？`, '删除', { type: 'warning' })
    await api.deleteFlow(f.id)
    await load()
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

async function openLogs(f) {
  logFlow.value = f
  logs.value = (await api.flowLogs(200)).filter((l) => l.flow_id === f.id)
  logDlg.value = true
}

onMounted(async () => {
  const meta = await api.meta()
  collections.value = meta.collections
  await load()
})
</script>

<style scoped>
.flow-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
.flow-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.flow-icon {
  width: 32px; height: 32px; border-radius: 9px; background: var(--primary-soft); color: var(--primary);
  display: flex; align-items: center; justify-content: center;
}
.flow-body { border-top: 1px dashed var(--line); padding-top: 10px; }
.flow-foot { display: flex; align-items: center; justify-content: space-between; border-top: 1px dashed var(--line); padding-top: 8px; }
.cond-box { border: 1px solid var(--line); border-radius: 10px; padding: 12px; background: var(--panel-2); }
.action-box { border: 1px solid var(--line); border-radius: 10px; padding: 12px; margin-bottom: 10px; background: var(--panel-2); }
.col { display: flex; flex-direction: column; }
</style>
