export const TYPE_LABEL = {
  string: '单行文本',
  text: '多行文本',
  number: '数字',
  integer: '整数',
  money: '金额',
  percent: '百分比',
  boolean: '布尔',
  date: '日期',
  datetime: '日期时间',
  select: '单选',
  multiselect: '多选',
  json: 'JSON',
  email: '邮箱',
  url: '链接',
  relation: '关联'
}

export const optionLabel = (field, value) =>
  field?.options?.find((o) => String(o.value) === String(value))?.label ?? value

export const optionColor = (field, value) =>
  field?.options?.find((o) => String(o.value) === String(value))?.color || ''
