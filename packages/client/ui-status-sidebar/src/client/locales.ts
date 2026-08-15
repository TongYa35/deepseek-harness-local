/** `status` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'status'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'sidebar.title': '状态',
  'metric.workspace': '工作区',
  'metric.model': '模型',
  'metric.gitBranch': 'Git 分支',
  'metric.thisHit': '本次命中',
  'metric.avgHit': '平均命中',
  'metric.sessionTokens': '会话 tokens',
  'metric.thisTokens': '本次 tokens',
  'metric.throughput': '吞吐速度',
  'metric.output': '输出',
  'metric.cache': '缓存',
  'metric.thisCost': '本次费用',
  'metric.session': '当前会话',
  'metric.context': '上下文',
  'metric.compact': '压缩阈值',
  'metric.sessionCost': '会话费用',
  'metric.balance': '余额',
  'value.none': '—',
  'value.tokensPerSecond': '{rate} tokens/秒',
  'value.percent': '{percent}%',
} as const

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<StatusKey, string> = {
  'sidebar.title': 'Status',
  'metric.workspace': 'Workspace',
  'metric.model': 'Model',
  'metric.gitBranch': 'Git branch',
  'metric.thisHit': 'This hit',
  'metric.avgHit': 'Avg hit',
  'metric.sessionTokens': 'Session tokens',
  'metric.thisTokens': 'This tokens',
  'metric.throughput': 'Throughput',
  'metric.output': 'Output',
  'metric.cache': 'Cache',
  'metric.thisCost': 'This cost',
  'metric.session': 'Current session',
  'metric.context': 'Context',
  'metric.compact': 'Compact threshold',
  'metric.sessionCost': 'Session cost',
  'metric.balance': 'Balance',
  'value.none': '—',
  'value.tokensPerSecond': '{rate} tok/s',
  'value.percent': '{percent}%',
}

/** Key domain of the `status` namespace (zh is the source of truth). */
export type StatusKey = keyof typeof zh
