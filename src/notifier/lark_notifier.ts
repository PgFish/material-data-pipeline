import { exec } from 'child_process';
import util from 'util';

const execPromise = util.promisify(exec);

export async function sendLarkNotification(reportText: string) {
    console.log(`[Notifier] 准备使用全局构建的 larksuite-cli 技能向飞书组报捷...`);
    
    // 我们将大模型的洞察推送给飞书群或人
    const CHAT_ID = process.env.LARK_CHAT_ID;
    
    if (!CHAT_ID) {
        console.warn("[WARN] 未配置 LARK_CHAT_ID，跳过实际发送，这里向您展示 AI 汇报的排版结果：");
        console.log("\n================ [飞书预览] ================");
        console.log(reportText);
        console.log("============================================\n");
        return;
    }

    try {
        // 利用 CLI `lark-cli im +messages-send --chat-id x --text ""` 
        const escapedText = reportText.replace(/"/g, '\\"');
        const cmd = `lark-cli im +messages-send --chat-id "${CHAT_ID}" --text "${escapedText}"`;
        
        const { stdout, stderr } = await execPromise(cmd);
        console.log(`[Notifier] 飞书卡片推送成功:`, stdout);
    } catch (e) {
        console.error("[Error] 飞书推送异常中断:", e);
    }
}
