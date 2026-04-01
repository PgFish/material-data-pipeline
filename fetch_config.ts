import axios from 'axios';
import { CONFIG } from './src/config';

async function fetchConfig() {
    console.log("正在为您拉取巨量引擎当前账号支持的素材指标与维度列表...");
    try {
        const response = await axios.get(`${CONFIG.OCEANENGINE.BASE_URL}/report/custom/config/get/`, {
            headers: { 'Access-Token': CONFIG.OCEANENGINE.ACCESS_TOKEN },
            params: {
                advertiser_id: CONFIG.OCEANENGINE.ADVERTISER_ID,
                data_topics: JSON.stringify(['MATERIAL_DATA'])
            }
        });
        
        const data = response.data?.data?.list?.[0];
        if (!data) {
            console.log("未拉取到配置", response.data);
            return;
        }

        const dims = data.dimensions || [];
        const metrics = data.metrics || [];

        console.log("========== 包含名词体的维度 (Dimensions) ==========");
        dims.forEach((d: any) => {
            if (d.field.includes('name') || d.field.includes('title') || d.field.includes('info')) {
                console.log(`[${d.field}] - ${d.name || d.description}`);
            }
        });

        console.log("\n========== 包含比率与播放的指标 (Metrics) ==========");
        metrics.forEach((m: any) => {
            if (m.field.includes('rate') || m.field.includes('ratio') || m.field.includes('play') || m.field.includes('convert') || m.field.includes('cost')) {
                console.log(`[${m.field}] - ${m.name || m.description}`);
            }
        });
        
    } catch (e: any) {
        console.error("查配置失败", e.response?.data || e.message);
    }
}

fetchConfig();
