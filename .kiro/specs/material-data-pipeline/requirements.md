# 广告素材数据流水线 (Material Data Pipeline) - 需求文档

## 概述

构建一条自动化的广告素材数据流水线，从巨量引擎（外部数据）和 Metabase（内部数据）拉取素材投放数据，经过清洗、合并后交由 AI 大模型进行分析，最终将洞察报告推送至飞书群。

---

## 需求 1

**用户故事：** 作为广告投放运营人员，我希望系统能自动从巨量引擎 API 拉取素材维度的投放数据，以便我不需要手动导出报表。

### 验收标准

1. WHEN 系统启动数据拉取流程 THEN 系统 SHALL 通过 OAuth2 接口自动发现当前 Token 授权下的所有广告主账户
2. WHEN 用户在 .env 中手动指定了广告主 ID THEN 系统 SHALL 优先使用该指定 ID 而非自动发现
3. WHEN 拉取单个广告主的素材报表数据时 THEN 系统 SHALL 支持自动分页，确保获取全量数据
4. WHEN API 返回原始数据 THEN 系统 SHALL 将嵌套的 dimensions/metrics 结构扁平化为统一的平面对象
5. WHEN 拉取完成 THEN 系统 SHALL 将原始数据落盘为 external.xlsx 文件
6. WHEN Access Token 未配置或失效 THEN 系统 SHALL 降级使用 Mock 数据并输出警告日志

---

## 需求 2

**用户故事：** 作为广告投放运营人员，我希望系统能自动从 Metabase 内部报表拉取转化数据，以便与外部投放数据进行关联分析。

### 验收标准

1. WHEN 系统启动内部数据拉取 THEN 系统 SHALL 通过 Metabase API 查询指定看板的报表数据
2. WHEN Metabase Session ID 未配置 THEN 系统 SHALL 降级使用 Mock 内部数据并输出警告日志
3. WHEN Metabase API 请求失败 THEN 系统 SHALL 抛出错误并记录详细的错误信息

---

## 需求 3

**用户故事：** 作为广告投放运营人员，我希望系统能将外部投放数据和内部转化数据按素材 ID 进行合并，以便生成完整的素材分析底表。

### 验收标准

1. WHEN 外部数据和内部数据都已获取 THEN 系统 SHALL 基于 material_id 字段进行左连接合并
2. WHEN 内部数据中不存在匹配的 material_id THEN 系统 SHALL 使用默认值（0）填充缺失的内部指标字段
3. WHEN 合并完成 THEN 系统 SHALL 将结果导出为 final_output.xlsx 文件
4. WHEN 合并数据时 THEN 系统 SHALL 将字段名映射为中文可读名称（如 stat_cost → 总消耗(元)）

---

## 需求 4

**用户故事：** 作为广告投放运营人员，我希望系统能利用 AI 大模型对合并后的素材数据进行智能分析，以便快速获得投放优化建议。

### 验收标准

1. WHEN 合并数据准备就绪 THEN 系统 SHALL 选取消耗 Top 5 的素材数据送入大模型分析
2. WHEN AI 分析完成 THEN 系统 SHALL 生成不超过 150 字的极简调优建议
3. WHEN OpenAI API Key 未配置 THEN 系统 SHALL 降级输出预置的 Mock 洞察报告

---

## 需求 5

**用户故事：** 作为广告投放运营人员，我希望 AI 分析报告能自动推送到飞书群，以便团队成员及时获取投放洞察。

### 验收标准

1. WHEN AI 报告生成完毕 THEN 系统 SHALL 通过飞书 CLI 将报告推送至指定群聊
2. WHEN 飞书群 ID 未配置 THEN 系统 SHALL 跳过实际发送并在控制台预览报告内容

---

## 需求 6

**用户故事：** 作为开发人员，我希望系统具备良好的容错和降级机制，以便在部分外部服务不可用时流水线仍能运行。

### 验收标准

1. WHEN 任何外部 API 调用失败 THEN 系统 SHALL 记录详细错误日志并提供有意义的错误信息
2. WHEN 数据输出目录不存在 THEN 系统 SHALL 自动创建所需的目录结构
3. WHEN 流水线执行过程中发生致命错误 THEN 系统 SHALL 以非零退出码终止进程
