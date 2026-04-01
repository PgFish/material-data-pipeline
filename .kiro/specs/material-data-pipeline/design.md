# 广告素材数据流水线 (Material Data Pipeline) - 技术设计文档

## 概述

本设计文档描述广告素材数据流水线的技术架构与实现方案。该流水线从巨量引擎（外部投放数据）和 Metabase（内部转化数据）两个数据源拉取素材维度的广告数据，经过扁平化清洗、字段映射、左连接合并后生成完整的素材分析底表，再交由 LangChain + GPT-4o 进行智能分析，最终将洞察报告推送至飞书群。

核心设计原则：
- 数据获取层和数据清洗层是当前重点，需要健壮的错误处理和降级机制
- AI 分析层保持现有设计，后续根据业务需求迭代分析标准
- 每个模块职责单一，通过 TypeScript 接口约束数据流转

## 架构

### 整体流水线架构

```mermaid
flowchart TD
    A[主入口 index.ts] --> B[数据获取层]
    B --> B1[巨量引擎 Extractor]
    B --> B2[Metabase Extractor]
    B1 --> C[数据清洗/合并层]
    B2 --> C
    C --> D[AI 分析层]
    D --> E[飞书推送层]

    subgraph 数据获取层
        B1 -->|OAuth2 账户发现| B1a[广告主列表]
        B1a -->|分页拉取| B1b[素材报表原始数据]
        B1b -->|扁平化| B1c[标准化素材对象]
        B1c -->|落盘| B1d[external.xlsx]
    end

    subgraph 数据清洗/合并层
        C1[外部数据] -->|material_id| C2[HashMap 索引]
        C3[内部数据] -->|material_id| C2
        C2 --> C4[左连接合并]
        C4 --> C5[字段映射为中文]
        C5 --> C6[落盘 final_output.xlsx]
    end
```

### 数据流向

```mermaid
sequenceDiagram
    participant Main as index.ts
    participant OE as OceanEngine Extractor
    participant MB as Metabase Extractor
    participant Proc as Merge Processor
    participant AI as LangChain Analysis
    participant Lark as Lark Notifier

    Main->>Main: 初始化目录结构
    Main->>Main: 计算目标日期(昨日)
    Main->>OE: fetchOceanEngineData(startDate, endDate)
    OE->>OE: 发现授权广告主账户
    OE->>OE: 分页拉取 + 扁平化
    OE->>OE: 落盘 external.xlsx
    OE-->>Main: ExternalMaterialRecord[]
    Main->>MB: fetchMetabaseData()
    MB-->>Main: InternalMaterialRecord[]
    Main->>Proc: mergeAndExport(extData, intData)
    Proc->>Proc: HashMap 索引 + 左连接
    Proc->>Proc: 落盘 final_output.xlsx
    Proc-->>Main: MergedMaterialRecord[]
    Main->>AI: analyzeMaterialWithAI(mergedData)
    AI-->>Main: AI 报告文本
    Main->>Lark: sendLarkNotification(report)
```

## 组件与接口

### 1. 巨量引擎数据获取器 (src/extractor/ocean_engine.ts)

这是数据获取层的核心组件，负责与巨量引擎 Marketing API v3.0 交互。

**公开接口：**

```typescript
/**
 * 获取当前 Token 授权下的所有广告主账户
 * @returns 广告主 ID 和名称的数组
 * @throws 当 API 返回非零 code 时抛出错误
 */
export async function fetchAuthorizedAdvertisers(): Promise<AdvertiserInfo[]>;

/**
 * 拉取指定日期范围内的素材报表数据
 * 自动处理：账户发现 → 分页拉取 → 扁平化 → 落盘
 * @param startDate - 开始日期 YYYY-MM-DD
 * @param endDate - 结束日期 YYYY-MM-DD
 * @returns 扁平化后的素材数据数组
 */
export async function fetchOceanEngineData(
  startDate: string,
  endDate: string
): Promise<ExternalMaterialRecord[]>;
```

**内部逻辑：**
- 账户发现优先级：.env 手动指定 > OAuth2 自动发现 > Mock 降级
- 分页策略：page_size=100，根据 page_info.total_page 自动翻页
- 扁平化：将 `{ dimensions: {...}, metrics: {...} }` 展开为平面对象
- 数值解析：stat_cost/ctr/play_3s_ratio 使用 `parseFloat`，show_cnt/click_cnt 使用 `parseInt`
- 容错：单个广告主拉取失败不阻塞其他账户，返回已拉取的部分数据

### 2. Metabase 数据获取器 (src/extractor/metabase.ts)

负责从 Metabase 内部报表系统拉取转化数据。

**公开接口：**

```typescript
/**
 * 查询 Metabase 指定看板的报表数据
 * @returns 内部转化数据数组
 * @throws 当 API 请求失败时抛出错误
 */
export async function fetchMetabaseData(): Promise<InternalMaterialRecord[]>;
```

**内部逻辑：**
- 目标看板：card/46359，参数 media="头条"
- 认证方式：X-Metabase-Session header
- 降级策略：Session ID 未配置时返回 Mock 数据

### 3. 数据合并处理器 (src/processor/merge_data.ts)

负责将外部投放数据和内部转化数据按 material_id 进行合并。

**公开接口：**

```typescript
/**
 * 基于 material_id 左连接合并外部和内部数据
 * 合并后映射字段名为中文，并导出为 Excel
 * @param externalData - 巨量引擎素材数据
 * @param internalData - Metabase 转化数据
 * @returns 合并后的完整素材记录数组
 */
export function mergeAndExport(
  externalData: ExternalMaterialRecord[],
  internalData: InternalMaterialRecord[]
): MergedMaterialRecord[];
```

**合并策略：**
- 使用 `Map<string, InternalMaterialRecord>` 构建内部数据的 HashMap 索引
- 以外部数据为主表进行左连接（Left Join）
- 未匹配的内部字段使用默认值 0 填充
- 字段映射规则见数据模型章节

### 4. AI 分析器 (src/ai/langchain_analysis.ts)

基于 LangChain + GPT-4o 对合并数据进行智能分析。（保持现有设计，后续迭代）

**公开接口：**

```typescript
export async function analyzeMaterialWithAI(
  mergedData: MergedMaterialRecord[]
): Promise<string>;
```

### 5. 飞书推送器 (src/notifier/lark_notifier.ts)

通过飞书 CLI 将 AI 报告推送至指定群聊。

**公开接口：**

```typescript
export async function sendLarkNotification(reportText: string): Promise<void>;
```

## 数据模型

### 类型定义

```typescript
/** 广告主信息 */
interface AdvertiserInfo {
  advertiser_id: string;
  advertiser_name: string;
}

/** 巨量引擎原始 API 响应中的单行数据 */
interface OceanEngineRawRow {
  dimensions: {
    material_id?: string;
    ad_platform_material_name?: string;
  };
  metrics: {
    stat_cost?: string;
    show_cnt?: string;
    click_cnt?: string;
    ctr?: string;
    play_duration_3s_rate?: string;
    play_over_rate?: string;
  };
}

/** 扁平化后的外部素材记录 */
interface ExternalMaterialRecord {
  advertiser_id: string;
  material_id: string;
  material_name: string;
  stat_cost: number;
  show_cnt: number;
  click_cnt: number;
  ctr: number;
  play_3s_ratio: number;
  play_over_ratio: number;
}

/** Metabase 内部转化记录 */
interface InternalMaterialRecord {
  material_id: string;
  convert_cnt: number;
  conversion_cost: number;
}

/** 合并后的完整素材记录（中文字段名） */
interface MergedMaterialRecord {
  '素材 ID': string;
  '素材名称': string;
  '总消耗(元)': number;
  '展示数': number;
  '点击率': number;
  '3秒播放率': number;
  '完播率': number;
  '内部转化数': number;
  '内部转化成本': number;
}
```

### 字段映射关系

| 外部字段 (ExternalMaterialRecord) | 内部字段 (InternalMaterialRecord) | 合并后字段 (MergedMaterialRecord) |
|---|---|---|
| material_id | material_id (关联键) | 素材 ID |
| material_name | - | 素材名称 |
| stat_cost | - | 总消耗(元) |
| show_cnt | - | 展示数 |
| ctr | - | 点击率 |
| play_3s_ratio | - | 3秒播放率 |
| play_over_ratio | - | 完播率 |
| - | convert_cnt | 内部转化数 |
| - | conversion_cost | 内部转化成本 |

### 数据扁平化规则

巨量引擎 API 返回的嵌套结构需要扁平化处理：

```
输入 (API 原始):
{
  dimensions: { material_id: "1001", ad_platform_material_name: "视频A" },
  metrics: { stat_cost: "105.8", show_cnt: "10000", ctr: "0.05" }
}

输出 (扁平化后):
{
  advertiser_id: "xxx",
  material_id: "1001",
  material_name: "视频A",
  stat_cost: 105.8,
  show_cnt: 10000,
  ctr: 0.05,
  play_3s_ratio: 0,
  play_over_ratio: 0
}
```

**数值类型转换规则：**
- 金额/比率类字段 (stat_cost, ctr, play_3s_ratio, play_over_ratio): `parseFloat(value || '0')`
- 计数类字段 (show_cnt, click_cnt): `parseInt(value || '0', 10)`
- 字符串字段 (material_id): `String(value || '')`
- 缺失字段统一使用默认值：数值为 `0`，字符串为 `''` 或 `'未知素材'`


## 正确性属性 (Correctness Properties)

*属性（Property）是指在系统所有合法执行路径中都应成立的特征或行为——本质上是对系统应做什么的形式化陈述。属性是连接人类可读规格说明与机器可验证正确性保证之间的桥梁。*

### Property 1: 扁平化保留所有字段且类型正确

*For any* 合法的巨量引擎 API 原始响应行（包含 dimensions 和 metrics 嵌套结构），扁平化后的 `ExternalMaterialRecord` 对象应满足：
- `material_id` 为字符串类型
- `stat_cost`, `ctr`, `play_3s_ratio`, `play_over_ratio` 为 number 类型（parseFloat 结果）
- `show_cnt`, `click_cnt` 为 number 类型（parseInt 结果）
- 缺失字段使用默认值（数值为 0，字符串为空或 '未知素材'）

**Validates: Requirements 1.4**

### Property 2: 分页拉取聚合完整性

*For any* 总页数 N（N ≥ 1）和每页数据量 M 的 API 响应序列，自动分页拉取后返回的数据总量应等于所有页数据量之和（即 Σ(每页记录数)）。

**Validates: Requirements 1.3**

### Property 3: 左连接合并正确性

*For any* 外部数据集 E 和内部数据集 I，基于 material_id 的左连接合并应满足：
- 合并结果的记录数等于外部数据集 E 的记录数
- 对于 E 中每条记录，如果 I 中存在匹配的 material_id，则合并记录包含对应的内部字段值
- 对于 E 中每条记录，如果 I 中不存在匹配的 material_id，则内部字段（内部转化数、内部转化成本）使用默认值 0

**Validates: Requirements 3.1, 3.2**

### Property 4: 合并后字段映射完整性

*For any* 合并后的 `MergedMaterialRecord` 对象，其键集合应恰好等于预定义的中文字段名集合：`{'素材 ID', '素材名称', '总消耗(元)', '展示数', '点击率', '3秒播放率', '完播率', '内部转化数', '内部转化成本'}`。

**Validates: Requirements 3.4**

### Property 5: Excel 序列化 round-trip

*For any* 合法的素材记录数组，将其写入 xlsx 文件后再读取回来，应能还原出等价的数据（数值精度允许浮点误差）。

**Validates: Requirements 1.5, 3.3**

### Property 6: Top N 选取正确性

*For any* 长度 ≥ 5 的合并数据集，选取消耗 Top 5 后的结果应满足：
- 结果长度为 5
- 结果按 `总消耗(元)` 降序排列
- 结果中每条记录的消耗值 ≥ 原数据集中未被选中的任意记录的消耗值

**Validates: Requirements 4.1**

## 错误处理

### 分层错误处理策略

| 层级 | 错误场景 | 处理方式 |
|---|---|---|
| 数据获取层 | Access Token 未配置/失效 | 降级返回 Mock 数据 + console.warn |
| 数据获取层 | Metabase Session 未配置 | 降级返回 Mock 数据 + console.warn |
| 数据获取层 | 巨量引擎单个广告主 API 失败 | 记录错误，返回已拉取的部分数据，不阻塞其他账户 |
| 数据获取层 | Metabase API 请求失败 | 抛出异常，由主流程捕获 |
| 数据获取层 | API 返回非零 code | 抛出 Error 并包含 code 和 message |
| 数据清洗层 | 字段缺失或为 null | 使用默认值填充（数值 0，字符串 '' 或 '未知素材'） |
| 数据清洗层 | 数值解析失败 (NaN) | parseFloat/parseInt 对 undefined 返回 NaN，需用 `|| '0'` 兜底 |
| AI 分析层 | OpenAI API Key 未配置 | 降级返回预置 Mock 洞察 |
| AI 分析层 | 大模型调用异常 | 返回错误提示文本，不中断流水线 |
| 推送层 | 飞书群 ID 未配置 | 跳过发送，控制台预览 |
| 推送层 | 飞书 CLI 执行失败 | 记录错误，不中断流水线 |
| 主流程 | 任何未捕获的致命错误 | console.error + process.exit(1) |

### 降级机制设计

```mermaid
flowchart TD
    A{Token 是否配置?} -->|否| B[返回 Mock 外部数据]
    A -->|是| C{广告主 ID 是否指定?}
    C -->|是| D[使用指定 ID]
    C -->|否| E{OAuth2 发现是否成功?}
    E -->|是| F[使用发现的账户列表]
    E -->|否| G[返回 Mock 外部数据]
    D --> H[分页拉取]
    F --> H
    H --> I{单个广告主拉取是否成功?}
    I -->|是| J[聚合数据]
    I -->|否| K[记录错误, 继续下一个]
```

## 测试策略

### 双轨测试方法

本项目采用单元测试 + 属性测试的双轨策略，确保全面覆盖。

### 属性测试 (Property-Based Testing)

**测试库：** [fast-check](https://github.com/dubzzz/fast-check) — TypeScript 生态最成熟的属性测试库

**配置要求：**
- 每个属性测试最少运行 100 次迭代
- 每个测试必须通过注释引用设计文档中的属性编号
- 标签格式：`Feature: material-data-pipeline, Property {number}: {property_text}`

**属性测试清单：**

| 属性编号 | 测试描述 | 生成器策略 |
|---|---|---|
| Property 1 | 扁平化保留所有字段且类型正确 | 生成随机的 OceanEngineRawRow（含随机字符串和数值字符串） |
| Property 2 | 分页拉取聚合完整性 | 生成随机页数 N 和每页随机数据量 M |
| Property 3 | 左连接合并正确性 | 生成随机的外部数据集和内部数据集（material_id 有交集和无交集的情况） |
| Property 4 | 合并后字段映射完整性 | 生成随机的 ExternalMaterialRecord 和 InternalMaterialRecord |
| Property 5 | Excel 序列化 round-trip | 生成随机的素材记录数组 |
| Property 6 | Top N 选取正确性 | 生成随机长度（≥5）的合并数据集，含随机消耗值 |

**每个属性测试必须由单个 property-based test 实现。**

### 单元测试

**测试框架：** vitest（与 TypeScript 生态兼容良好）

**单元测试聚焦场景：**

- 边界条件：Token 未配置时的 Mock 降级、Session ID 未配置时的 Mock 降级、API Key 未配置时的 Mock 降级
- 具体示例：.env 中指定广告主 ID 时的优先级逻辑、Metabase API 正确调用参数验证
- 错误条件：API 返回非零 code 时的异常抛出、Metabase 请求失败时的错误传播
- 集成点：目录自动创建、飞书群 ID 未配置时的控制台预览

### 测试目录结构

```
src/
├── __tests__/
│   ├── extractor/
│   │   ├── ocean_engine.test.ts      # 巨量引擎单元测试
│   │   └── metabase.test.ts          # Metabase 单元测试
│   ├── processor/
│   │   └── merge_data.test.ts        # 数据合并单元测试
│   ├── properties/
│   │   ├── flatten.property.test.ts  # Property 1: 扁平化属性测试
│   │   ├── pagination.property.test.ts # Property 2: 分页属性测试
│   │   ├── merge.property.test.ts    # Property 3+4: 合并属性测试
│   │   ├── xlsx-roundtrip.property.test.ts # Property 5: Excel round-trip
│   │   └── topn.property.test.ts     # Property 6: Top N 属性测试
```
