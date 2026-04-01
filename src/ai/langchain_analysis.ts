import { ChatOpenAI } from "@langchain/openai";
import { PromptTemplate } from "@langchain/core/prompts";

export async function analyzeMaterialWithAI(mergedData: any[]) {
    console.log("[AI Analytics] 初始化大模型推理节点(LangChain)....");
    
    if (!process.env.OPENAI_API_KEY) {
        console.warn("[WARN] 未检测到大模型 API Key。跳过真实的 LangChain 调用，输出预置 Mock 洞察。");
        return "【AI 素材跑量洞察（LangChain占位符）】\n\n- 今日高消耗起量素材：大促销吸睛视频A，但转化成本略高于预期，建议测试降出价。\n- 今日高转化效果素材：干货说理视频B，点击率偏低但完播较高，考虑作为长尾重点放量。";
    }

    try {
        const model = new ChatOpenAI({
            modelName: "gpt-4o",
            temperature: 0.3
        });
        
        // 我们只传头部高消耗前5的去分析防止 token 超额
        const topData = mergedData.sort((a, b) => b['总消耗(元)'] - a['总消耗(元)']).slice(0, 5);
        
        const promptInfo = topData.map(d => 
            `[${d['素材名称']}] 消耗: ${d['总消耗(元)']}, 转化成本: ${d['内部转化成本']}, 完播率: ${d['完播率']}`
        ).join("\n");

        const prompt = PromptTemplate.fromTemplate(`
作为一名资深的字节跳动广告投放优化师，请分析以下高消耗广告素材的表现，并给出不超过 150 字的极简调优建议，适合在公司飞书群内推送：
{data}
        `);

        console.log("[AI Analytics] 模型正在思考推演中...");
        const chain = prompt.pipe(model);
        const result = await chain.invoke({ data: promptInfo });
        
        return result.content;
    } catch (e) {
         console.error("[Error] AI 分析生成异常:", e);
         return "预警：生成分析报告失败，大模型服务可能限流。";
    }
}
