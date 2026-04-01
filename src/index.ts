import { fetchOceanEngineData } from './extractor/ocean_engine';
import { fetchMetabaseData } from './extractor/metabase';
import { mergeAndExport } from './processor/merge_data';
import { analyzeMaterialWithAI } from './ai/langchain_analysis';
import { sendLarkNotification } from './notifier/lark_notifier';
import { CONFIG } from './config';
import fs from 'fs';
import path from 'path';

async function main() {
    console.log("\n=======================================================");
    console.log("  🚀 广告素材数据全流程自动化智能基座 (Node.js/LangChain 强驱版) ");
    console.log("=======================================================\n");
    
    // 初始化数据落盘环境 (依据您的新版配置构建 input/output 结构)
    const outDir = path.dirname(CONFIG.PATHS.OUTPUT_DATA);
    if (!fs.existsSync(outDir)){
        fs.mkdirSync(outDir, { recursive: true });
    }
    const inDir = path.dirname(CONFIG.PATHS.EXTERNAL_DATA);
    if (!fs.existsSync(inDir)){
        fs.mkdirSync(inDir, { recursive: true });
    }

    // 设置昨日日期作为跑量溯源的界限
    const today = new Date();
    today.setDate(today.getDate() - 1);
    const targetDate = today.toISOString().split('T')[0];

    try {
        // [阶段 2: 数据拉取层]
        const extData = await fetchOceanEngineData(targetDate, targetDate);
        const intData = await fetchMetabaseData();
        
        // [阶段 3: 数据加工层 - XLOOKUP 代替版合并]
        const finalData = mergeAndExport(extData, intData);
        
        // [阶段 3: AI 大模型分析层]
        const aiReport = await analyzeMaterialWithAI(finalData);
        
        // [阶段 4: 推送中枢]
        await sendLarkNotification(aiReport as string);
        
        console.log("\n✅ ========== 自动化流水线执行圆满结束 ==========");
    } catch (e) {
        console.error("\n❌ [致命错误] 流水线执行异常终止:", e);
        process.exit(1);
    }
}

main();
