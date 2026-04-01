/** 广告主信息 */
export interface AdvertiserInfo {
  advertiser_id: string;
  advertiser_name: string;
}

/** 巨量引擎原始 API 响应中的单行数据 */
export interface OceanEngineRawRow {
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
export interface ExternalMaterialRecord {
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
export interface InternalMaterialRecord {
  material_id: string;
  convert_cnt: number;
  conversion_cost: number;
}

/** 合并后的完整素材记录（中文字段名） */
export interface MergedMaterialRecord {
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
