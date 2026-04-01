import * as xlsx from 'xlsx';
import path from 'path';
import { CONFIG } from '../config';
import { ExternalMaterialRecord, InternalMaterialRecord, MergedMaterialRecord } from '../types';

export function mergeAndExport(externalData: ExternalMaterialRecord[], internalData: InternalMaterialRecord[]): MergedMaterialRecord[] {
    console.log(`[Processor] 开始进行底表联查与 XLOOKUP 嵌合... 外表:${externalData.length}条, 内表:${internalData.length}条`);
    
    // 建立基于 material_id 的哈希映射，代替 pandas 的 merge / excel 的 xlookup
    const internalMap = new Map<string, InternalMaterialRecord>();
    for (const row of internalData) {
        internalMap.set(String(row.material_id), row);
    }
    
    const finalData: MergedMaterialRecord[] = [];
    for (const extRow of externalData) {
        const materialId = String(extRow.material_id);
        const intRow = internalMap.get(materialId) || {};
        
        // 嵌合数据
        finalData.push({
            '素材 ID': materialId,
            '素材名称': extRow.material_name || '未命名素材',
            '总消耗(元)': extRow.stat_cost || 0,
            '展示数': extRow.show_cnt || 0,
            '点击率': extRow.ctr || 0,
            '3秒播放率': extRow.play_3s_ratio || 0,
            '完播率': extRow.play_over_ratio || 0,
            '内部转化数': intRow.convert_cnt || 0,
            '内部转化成本': intRow.conversion_cost || 0
        });
    }
    
    // 生成 Excel 并落盘
    const worksheet = xlsx.utils.json_to_sheet(finalData);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, '合并分析底表');
    
    xlsx.writeFile(workbook, CONFIG.PATHS.OUTPUT_DATA);
    console.log(`[Processor] 嵌合落盘完成！输出至 ${CONFIG.PATHS.OUTPUT_DATA}`);
    
    return finalData;
}
