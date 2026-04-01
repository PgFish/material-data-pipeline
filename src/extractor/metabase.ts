import axios from 'axios';
import { CONFIG } from '../config';
import { InternalMaterialRecord } from '../types';

export async function fetchMetabaseData(): Promise<InternalMaterialRecord[]> {
    console.log(`[Extactor] 开始查询 Metabase 内部报表数据 (内表)...`);
    
    if (!CONFIG.METABASE.SESSION_ID) {
        console.warn("[WARN] 未配置 METABASE_SESSION_ID，降级使用 Mock 内部数据");
        return [
            { material_id: "1001", convert_cnt: 50, conversion_cost: 2.1 },
            { material_id: "1002", convert_cnt: 10, conversion_cost: 5.0 }
        ] as InternalMaterialRecord[];
    }

    // 适配看板 46359
    const url = `${CONFIG.METABASE.BASE_URL}/api/card/46359/query/json`;
    
    try {
        const response = await axios.post(url, {
            parameters: [
                { type: "category", target: ["variable", ["template-tag", "media"]], value: "头条" }
            ]
        }, {
            headers: {
                'X-Metabase-Session': CONFIG.METABASE.SESSION_ID,
                'Content-Type': 'application/json'
            }
        });
        
        return response.data?.data?.rows || [];
    } catch (e) {
        console.error("[Error] Metabase 内表拉取失败!:", e);
        throw e;
    }
}
