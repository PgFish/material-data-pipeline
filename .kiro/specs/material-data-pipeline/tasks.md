# 实现计划：广告素材数据流水线 (Material Data Pipeline)

## 概述

基于现有代码基础，完善类型定义、增强数据获取层健壮性、完善数据清洗/合并逻辑，并补充测试覆盖。AI 分析和飞书推送保持现有实现不变。

## Tasks

- [x] 1. 完善类型定义与项目基础设施
  - [x] 1.1 创建 `src/types.ts`，定义所有 TypeScript 接口
    - 定义 `AdvertiserInfo`、`OceanEngineRawRow`、`ExternalMaterialRecord`、`InternalMaterialRecord`、`MergedMaterialRecord` 接口
    - 导出所有接口供各模块引用
    - _Requirements: 1.4, 3.4_

  - [x] 1.2 安装测试依赖并配置测试框架
    - 安装 `vitest` 和 `fast-check` 作为 devDependencies
    - 在 `package.json` 中添加 `"test": "vitest --run"` 脚本
    - 创建 `vitest.config.ts` 基础配置
    - _Requirements: 全局_

  - [x] 1.3 将现有模块的 `any` 类型替换为 `src/types.ts` 中定义的接口
    - 更新 `src/extractor/ocean_engine.ts` 的函数签名和内部类型
    - 更新 `src/extractor/metabase.ts` 的函数签名和返回类型
    - 更新 `src/processor/merge_data.ts` 的函数签名和内部类型
    - _Requirements: 1.4, 2.1, 3.1, 3.4_

- [ ] 2. Checkpoint - 确保类型定义无编译错误
  - 确保所有文件无 TypeScript 编译错误，ask the user if questions arise.

- [ ] 3. 增强巨量引擎数据获取层
  - [ ] 3.1 提取扁平化逻辑为独立的纯函数 `flattenRawRow`
    - 在 `src/extractor/ocean_engine.ts` 中将扁平化逻辑从 `fetchMaterialDataForAdvertiser` 内联代码提取为独立的 `export function flattenRawRow(raw: OceanEngineRawRow, advertiserId: string): ExternalMaterialRecord`
    - 确保数值解析规则：金额/比率用 `parseFloat`，计数用 `parseInt`，缺失字段使用默认值
    - _Requirements: 1.4_

  - [ ]* 3.2 编写属性测试：扁平化保留所有字段且类型正确
    - **Property 1: 扁平化保留所有字段且类型正确**
    - 使用 fast-check 生成随机 `OceanEngineRawRow`，验证 `flattenRawRow` 输出字段完整且类型正确
    - 创建 `src/__tests__/properties/flatten.property.test.ts`
    - **Validates: Requirements 1.4**

  - [ ] 3.3 增强分页拉取的错误处理
    - 在 `fetchMaterialDataForAdvertiser` 中增加对 API 返回非零 code 的明确错误日志
    - 确保单个广告主拉取失败时返回已拉取的部分数据，不阻塞其他账户
    - _Requirements: 1.3, 6.1_

  - [ ]* 3.4 编写属性测试：分页拉取聚合完整性
    - **Property 2: 分页拉取聚合完整性**
    - 使用 fast-check 生成随机页数和每页数据量，mock axios 验证聚合后数据总量正确
    - 创建 `src/__tests__/properties/pagination.property.test.ts`
    - **Validates: Requirements 1.3**

  - [ ]* 3.5 编写巨量引擎单元测试
    - 创建 `src/__tests__/extractor/ocean_engine.test.ts`
    - 测试 Token 未配置时的 Mock 降级
    - 测试 .env 指定广告主 ID 时的优先级逻辑
    - 测试 API 返回非零 code 时的错误处理
    - _Requirements: 1.1, 1.2, 1.6, 6.1_

- [ ] 4. 增强 Metabase 数据获取层
  - [ ] 4.1 为 `fetchMetabaseData` 添加类型约束和响应数据校验
    - 使用 `InternalMaterialRecord` 接口约束返回类型
    - 对 API 响应数据进行基本字段校验，确保 `material_id`、`convert_cnt`、`conversion_cost` 存在
    - _Requirements: 2.1, 2.3_

  - [ ]* 4.2 编写 Metabase 单元测试
    - 创建 `src/__tests__/extractor/metabase.test.ts`
    - 测试 Session ID 未配置时的 Mock 降级
    - 测试 API 请求失败时的错误抛出
    - _Requirements: 2.2, 2.3_

- [ ] 5. Checkpoint - 确保数据获取层测试通过
  - 确保所有测试通过，ask the user if questions arise.

- [ ] 6. 完善数据合并处理器
  - [ ] 6.1 重构 `mergeAndExport` 使用类型接口
    - 将函数签名改为 `(externalData: ExternalMaterialRecord[], internalData: InternalMaterialRecord[]): MergedMaterialRecord[]`
    - 确保左连接逻辑：以外部数据为主表，内部数据未匹配时使用默认值 0
    - 确保字段映射完整覆盖设计文档中定义的 9 个中文字段
    - _Requirements: 3.1, 3.2, 3.4_

  - [ ]* 6.2 编写属性测试：左连接合并正确性
    - **Property 3: 左连接合并正确性**
    - 使用 fast-check 生成随机外部/内部数据集，验证合并结果记录数等于外部数据集记录数，匹配/未匹配字段值正确
    - 创建 `src/__tests__/properties/merge.property.test.ts`
    - **Validates: Requirements 3.1, 3.2**

  - [ ]* 6.3 编写属性测试：合并后字段映射完整性
    - **Property 4: 合并后字段映射完整性**
    - 验证合并后每条记录的键集合恰好等于预定义的 9 个中文字段名集合
    - 在 `src/__tests__/properties/merge.property.test.ts` 中追加
    - **Validates: Requirements 3.4**

  - [ ]* 6.4 编写属性测试：Excel 序列化 round-trip
    - **Property 5: Excel 序列化 round-trip**
    - 使用 fast-check 生成随机素材记录数组，写入 xlsx 后读取回来验证数据等价（允许浮点误差）
    - 创建 `src/__tests__/properties/xlsx-roundtrip.property.test.ts`
    - **Validates: Requirements 1.5, 3.3**

  - [ ]* 6.5 编写数据合并单元测试
    - 创建 `src/__tests__/processor/merge_data.test.ts`
    - 测试空数据集合并、全匹配合并、部分匹配合并
    - 测试字段映射正确性
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [ ] 7. Checkpoint - 确保数据合并层测试通过
  - 确保所有测试通过，ask the user if questions arise.

- [ ] 8. 完善主流程编排与集成
  - [ ] 8.1 更新 `src/index.ts` 使用类型接口
    - 引入 `src/types.ts` 中的类型
    - 确保目录自动创建逻辑正确
    - _Requirements: 6.2_

  - [ ]* 8.2 编写属性测试：Top N 选取正确性
    - **Property 6: Top N 选取正确性**
    - 使用 fast-check 生成长度 ≥ 5 的随机合并数据集，验证 Top 5 选取结果长度、排序、值正确
    - 创建 `src/__tests__/properties/topn.property.test.ts`
    - **Validates: Requirements 4.1**

- [ ] 9. Final Checkpoint - 确保所有测试通过
  - 确保所有测试通过，ask the user if questions arise.

## Notes

- 标记 `*` 的子任务为可选测试任务，可跳过以加速 MVP
- AI 分析层（src/ai/langchain_analysis.ts）和飞书推送层（src/notifier/lark_notifier.ts）保持现有实现不变
- 每个任务引用了具体的需求编号以确保可追溯性
- 属性测试验证系统的通用正确性属性，单元测试验证具体边界和错误场景
