import axios from 'axios';
import * as xlsx from 'xlsx';
import { CONFIG } from '../config';
import { AdvertiserInfo, OceanEngineRawRow, ExternalMaterialRecord } from '../types';

/**
 * 第一步：通过 OAuth2 接口获取当前 Token 授权下的所有广告主账户列表
 * 文档: https://open.oceanengine.com/labels/7/docs/1696710506574848
 */
export async function fetchAuthorizedAdvertisers(): Promise<AdvertiserInfo[]> {
    console.log(`\n[Extractor/OceanEngine] 正在通过 OAuth2 接口发现当前 Token 授权的广告主账户...`);

    const url = 'https://api.oceanengine.com/open_api/oauth2/advertiser/get/';

    try {
        const response = await axios.get(url, {
            headers: {
                'Access-Type': 'application/json',
                'Access-Token': CONFIG.OCEANENGINE.ACCESS_TOKEN
            }
        });

        const responseData = response.data;
        if (responseData.code !== 0) {
            throw new Error(`获取授权账户失败: [${responseData.code}] ${responseData.message}`);
        }

        const list = responseData.data?.list || [];
        console.log(`[Extractor/OceanEngine] 发现 ${list.length} 个授权账户:`);
        list.forEach((item: { advertiser_id: string | number; advertiser_name?: string }) => {
            console.log(`  - [${item.advertiser_id}] ${item.advertiser_name || '未命名'}`);
        });

        return list.map((item: { advertiser_id: string | number; advertiser_name?: string }) => ({
            advertiser_id: String(item.advertiser_id),
            advertiser_name: item.advertiser_name || '未命名'
        }));
    } catch (error: any) {
        console.error('[Error] 获取授权账户列表失败:', error.message);
        throw error;
    }
}

/**
 * 第二步：针对单个广告主，拉取素材维度的自定义报表数据
 * 支持自动分页、扁平化清洗、本地落盘
 */
export async function fetchOceanEngineData(startDate: string, endDate: string): Promise<ExternalMaterialRecord[]> {
    console.log(`\n[Extractor/OceanEngine] 开始拉取巨量引擎外部素材报表数据 (周期: ${startDate} 至 ${endDate})...`);

    if (!CONFIG.OCEANENGINE.ACCESS_TOKEN) {
        console.warn('[WARN] 未配置 OCEAN_ACCESS_TOKEN，降级使用 Mock 数据。');
        return getMockData();
    }

    // —— 先通过 OAuth2 接口自动发现授权账户 ——
    let advertiserIds: string[] = [];

    if (CONFIG.OCEANENGINE.ADVERTISER_ID) {
        // 如果用户在 .env 中手动指定了，优先使用
        advertiserIds = [CONFIG.OCEANENGINE.ADVERTISER_ID];
        console.log(`[Extractor/OceanEngine] 使用 .env 中手动指定的广告主: ${advertiserIds[0]}`);
    } else {
        // 否则自动发现
        const accounts = await fetchAuthorizedAdvertisers();
        if (accounts.length === 0) {
            console.warn('[WARN] 未找到任何授权账户，降级使用 Mock 数据。');
            return getMockData();
        }
        advertiserIds = accounts.map(a => a.advertiser_id);
    }

    // —— 遍历所有广告主账户，聚合素材数据 ——
    let allData: ExternalMaterialRecord[] = [];

    for (const advId of advertiserIds) {
        console.log(`\n[Extractor/OceanEngine] >>> 正在拉取广告主 [${advId}] 的素材数据...`);
        const advData = await fetchMaterialDataForAdvertiser(advId, startDate, endDate);
        allData = allData.concat(advData);
    }

    // 落盘到 external.xlsx
    if (allData.length > 0) {
        const worksheet = xlsx.utils.json_to_sheet(allData);
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, '巨量原表');
        xlsx.writeFile(workbook, CONFIG.PATHS.EXTERNAL_DATA);
        console.log(`\n[Extractor/OceanEngine] 原始数据 (外表) 已落盘至: ${CONFIG.PATHS.EXTERNAL_DATA}`);
    }

    console.log(`[Extractor/OceanEngine] 拉取完毕！共获取到 ${allData.length} 条素材数据。`);
    return allData;
}

/**
 * 针对单个广告主 ID 拉取素材报表（含自动翻页）
 */
async function fetchMaterialDataForAdvertiser(advertiserId: string, startDate: string, endDate: string): Promise<ExternalMaterialRecord[]> {
    const url = `${CONFIG.OCEANENGINE.BASE_URL}/report/custom/get/`;
    let advData: ExternalMaterialRecord[] = [];
    let currentPage = 1;
    let totalPage = 1;

    try {
        do {
            console.log(`  [页 ${currentPage}] 正在抓取...`);

            const response = await axios.get(url, {
                headers: {
                    'Access-Token': CONFIG.OCEANENGINE.ACCESS_TOKEN,
                    'Content-Type': 'application/json'
                },
                params: {
                    advertiser_id: advertiserId,
                    data_topic: 'MATERIAL_DATA',
                    dimensions: JSON.stringify(['material_id', 'ad_platform_material_name']),
                    metrics: JSON.stringify([
                        'stat_cost',
                        'show_cnt',
                        'click_cnt',
                        'ctr',
                        'play_duration_3s_rate',
                        'play_over_rate'
                    ]),
                    filters: JSON.stringify([]),
                    start_time: startDate,
                    end_time: endDate,
                    order_by: JSON.stringify([{ field: 'stat_cost', type: 'DESC' }]),
                    page: currentPage,
                    page_size: 100
                }
            });

            const responseData = response.data;
            if (responseData.code !== 0) {
                console.error(`  [WARN] 广告主 ${advertiserId} 返回异常: [${responseData.code}] ${responseData.message}`);
                break;
            }

            const list = responseData.data?.rows || [];

            // 扁平化清洗
            const flattenedList = list.map((item: OceanEngineRawRow) => {
                const dims = item.dimensions || {};
                const mets = item.metrics || {};
                return {
                    advertiser_id: advertiserId,
                    material_id: String(dims.material_id || ''),
                    material_name: dims.ad_platform_material_name || '未知素材',
                    stat_cost: parseFloat(mets.stat_cost || '0'),
                    show_cnt: parseInt(mets.show_cnt || '0', 10),
                    click_cnt: parseInt(mets.click_cnt || '0', 10),
                    ctr: parseFloat(mets.ctr || '0'),
                    play_3s_ratio: parseFloat(mets.play_duration_3s_rate || '0'),
                    play_over_ratio: parseFloat(mets.play_over_rate || '0')
                };
            });

            advData = advData.concat(flattenedList);

            const pageInfo = responseData.data?.page_info;
            if (pageInfo) {
                totalPage = parseInt(pageInfo.total_page, 10);
            }
            currentPage++;

        } while (currentPage <= totalPage);

        console.log(`  [完成] 广告主 ${advertiserId} 共拉取 ${advData.length} 条素材。`);
        return advData;

    } catch (error: any) {
        console.error(`[Error] 广告主 ${advertiserId} 请求失败:`, error.message);
        return advData; // 返回已拉取的部分数据，不阻塞其他账户
    }
}

/**
 * Mock 数据（开发阶段无 Token 时使用）
 */
function getMockData(): ExternalMaterialRecord[] {
    return [
        { advertiser_id: 'mock', material_id: '1001', material_name: '大促销吸睛视频A', stat_cost: 105.8, show_cnt: 10000, click_cnt: 500, ctr: 0.05, play_3s_ratio: 0.35, play_over_ratio: 0.1 },
        { advertiser_id: 'mock', material_id: '1002', material_name: '干货说理视频B', stat_cost: 50.2, show_cnt: 8000, click_cnt: 240, ctr: 0.03, play_3s_ratio: 0.15, play_over_ratio: 0.05 }
    ];
}
