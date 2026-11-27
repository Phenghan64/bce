/* Deterministic progression checks; the API remains the scientific authority. */
(() => {
  function checkStep(step, config) {
    if (step === 1) return config.receptor ? null : {step,field:'receptor-file',message:'请先上传或准备受体。'};
    if (step === 2) {
      const count = (config.ligands || []).reduce((n,item)=>n+(item.states?.length || 1),0);
      return count>=1 && count<=100 ? null : {step,field:'open-library',message:count>100?'最多 100 个对接任务。':'请先选择配体。'};
    }
    if (step === 3) {
      for (const [group,limits,fields] of [['center',[-1000,1000],['cx','cy','cz']],['size',[1,200],['sx','sy','sz']]]) {
        const values = config.box?.[group] || [];
        for (let i=0;i<3;i++) if (typeof values[i]!=='number' || !Number.isFinite(values[i]) || values[i]<limits[0] || values[i]>limits[1]) {
          return {step,field:fields[i],message:group==='center'?'请填写有效中心坐标（−1000～1000 Å）。':'搜索盒尺寸须为 1～200 Å。'};
        }
      }
      for (const [name,field,label,low,high,integer] of [
        ['exhaustiveness','exhaustiveness','搜索强度',1,64,true],['num_modes','num_modes','姿态数',1,20,true],
        ['energy_range','energy_range','能量范围',0,20,false],['seed','seed','随机种子',0,2147483647,true],['cpu','cpu','CPU',1,32,true]]) {
        const value=config.params?.[name];
        if (!Number.isFinite(value) || value<low || value>high || (integer && !Number.isInteger(value))) return {step,field,message:`${label}须为 ${low}～${high}${integer?' 的整数':''}。`};
      }
      if (!config.siteConfirmed) return {step,field:'site-confirm',message:'请确认目标位点与搜索盒。'};
    }
    return null;
  }
  function firstError(config, beforeStep=4) {
    for (let step=1;step<beforeStep;step++) { const error=checkStep(step,config); if (error) return error; }
    return null;
  }
  window.VinaFlow={checkStep,firstError};
})();
