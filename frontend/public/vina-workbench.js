(() => {
  const API = "/doho/research-api";
  const $ = (id) => document.getElementById(id);
  let receptor = null;
  let ligands = [];
  let ligandStatus = {};
  const statusLabel = value => ({succeeded:"已完成",failed:"失败",running:"运行中",queued:"待运行",timed_out:"超时",stopped:"已停止",skipped:"未运行"}[value] || value || "待运行");
  let pollTimer = null;
  let polling = false;
  let runBusy = false;
  let activeRunId = null;
  let cancelInFlight = false;
  let disabledBeforeRun = [];
  let libraryCatalog = null;
  let librarySelection = new Set();
  let currentStep = 1;
  let readingFiles = false;
  let lastReport = null;
  let submittedSignature = null;
  let resultSignature = null;
  let historicalReport = null;
  let historyLoading = false;
  let lastResultRequest = '';
  let agentConversationId = null;
  let agentBusy = false;
  const V = window.VinaScene;
  const poseLoader = new V.LatestRequest(), siteLoader = new V.LatestRequest();
  const resultLoader = new V.LatestRequest();
  let poseScene = null, siteScene = null, siteReceptor = null;
  const structureCache = new Map();
  async function structureText(url,signal) {
    if (structureCache.has(url)) return structureCache.get(url);
    const text=await V.readText(url,signal); structureCache.set(url,text); return text;
  }
  function sceneFor(kind) {
    if (kind==='pose') return poseScene ||= new V.Scene($('viewer3d'));
    return siteScene ||= new V.Scene($('site3d'));
  }
  function syncSiteBox() {
    if (!siteScene?.receptor) return;
    try { siteScene.setBox(flowConfig().box); } catch { siteScene.setBox(null); }
  }
  async function previewSite() {
    if (!receptor) return;
    if (siteReceptor===receptor && siteScene?.receptor) { syncSiteBox(); siteScene.resize(); return; }
    const source=receptor;
    $('site-loading').classList.remove('hidden'); $('site-loading').textContent='正在加载受体…'; $('site-retry').classList.add('hidden');
    siteScene?.clear();
    await siteLoader.run(async signal=>{
      const text=source.content_base64?atob(source.content_base64):await structureText(artifactUrl(source.preparation_id,`results/vina-receptors/${source.preparation_id}/receptor.pdbqt`),signal);
      return V.parse(text);
    },parsed=>{sceneFor('site').setReceptor(parsed);siteReceptor=source;syncSiteBox();$('site-loading').classList.add('hidden');},error=>{siteScene?.clear();siteReceptor=null;$('site-loading').textContent=error.message;$('site-retry').classList.remove('hidden');});
  }
  function resizeScenes() { siteScene?.resize(); poseScene?.resize(); }
  function toggleExpanded(id,button) {
    const expanded=$(id).classList.toggle('is-expanded');
    $(button).textContent=expanded?'退出全屏':'全屏'; resizeScenes();
  }
  function flowConfig() {
    const params=Object.fromEntries(['exhaustiveness','num_modes','energy_range','seed','cpu'].map(id=>[id,readNumber(id)]));
    params.seeds=$('evaluation-profile').value==='standard'?[42,2026,20261021]:[params.seed];
    return {receptor,ligands,siteConfirmed:$('site-confirm').checked,
      box:{center:['cx','cy','cz'].map(readNumber),size:['sx','sy','sz'].map(readNumber)},params};
  }
  function inputSignature() {
    const config=flowConfig();
    return JSON.stringify({...config,ligands:ligands.map(x=>x.library_compound_id?{library_compound_id:x.library_compound_id,library_version:x.library_version}:{id:x.id,name:x.name,content_base64:x.content_base64})});
  }
  function clearStepError() {
    $('step-error').classList.add('hidden'); $('step-error').textContent='';
    document.querySelectorAll('[aria-invalid="true"]').forEach(input=>input.removeAttribute('aria-invalid'));
  }
  function updateWizard() {
    const config=flowConfig();
    document.querySelectorAll('[data-step]').forEach(button=>{
      const step=Number(button.dataset.step), blocked=step>currentStep && Boolean(window.VinaFlow.firstError(config,step));
      button.disabled=(historicalReport || historyLoading) ? step!==4 : blocked || (preparationBusy && step!==1);
      button.classList.toggle('active',step===currentStep);
      button.classList.toggle('done',step<4 && !window.VinaFlow.checkStep(step,config));
      if (step===currentStep) button.setAttribute('aria-current','step'); else button.removeAttribute('aria-current');
    });
    $('step-caption').textContent=`${currentStep} / 4`; $('footer-count').textContent=`${currentStep} / 4`;
    $('wizard-prev').disabled=currentStep===1 || preparationBusy || Boolean(historicalReport) || historyLoading;
    $('wizard-next').hidden=currentStep===4; $('wizard-next').disabled=preparationBusy || readingFiles;
    $('run-vina').hidden=currentStep!==4;
    $('run-vina').disabled=(runBusy && (!activeRunId || cancelInFlight)) || preparationBusy || readingFiles || historyLoading || (!runBusy && !historicalReport && agentBusy);
    $('load-demo').hidden=Boolean(historicalReport) || historyLoading;
    $('run-vina').textContent=historicalReport?'新建对接':runBusy?(cancelInFlight?'正在停止…':'停止对接'):lastReport && inputSignature()===resultSignature?'再次运行':'开始对接';
    $('run-summary-toggle').hidden=!historicalReport;
    if (!$('run-summary-details').dataset.history || $('run-summary-details').dataset.history!==String(Boolean(historicalReport))) {
      $('run-summary-details').open=!historicalReport;
      $('run-summary-details').dataset.history=String(Boolean(historicalReport));
    }
    if (historicalReport) {
      const vina=historicalReport.vina || historicalReport.result?.vina;
      const {box,params}=vina.configuration;
      const succeeded=vina.results.filter(item=>item.status==='succeeded').length;
      $('run-summary').innerHTML=[['任务',historicalReport.run_id],['种子任务',`${succeeded} / ${vina.results.length} 成功`],['搜索盒',`${box.center.join(', ')} · ${box.size.join(' × ')} Å`],['计算参数',`E${params.exhaustiveness} · ${params.num_modes} 姿态 · CPU ${params.cpu} · seeds ${(params.seeds || [params.seed]).join(' / ')}`]].map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
      return;
    }
    const count=ligands.reduce((n,x)=>n+(x.states?.length || 1),0)*config.params.seeds.length;
    const box=config.box;
    const rows=[['受体',receptor?.name || '未准备'],['配体',`${ligands.length} 个 · ${count} 个对接任务`],
      ['搜索盒',`${box.center.join(', ')} · ${box.size.join(' × ')} Å`],
      ['计算参数',`${$('evaluation-profile').value==='standard'?'标准评估':$('evaluation-profile').value==='quick'?'快速预览':'自定义'} · E${config.params.exhaustiveness} · ${config.params.num_modes} 姿态 · CPU ${config.params.cpu} · seeds ${config.params.seeds.join(' / ')}`]];
    $('run-summary').innerHTML=rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  }
  function showStep(step,{focus=false}={}) {
    document.querySelectorAll('.is-expanded').forEach(el=>el.classList.remove('is-expanded'));
    $('pose-fullscreen').textContent='全屏'; $('site-fullscreen').textContent='全屏';
    currentStep=step;
    document.querySelectorAll('[data-panel]').forEach(panel=>panel.hidden=Number(panel.dataset.panel)!==step);
    clearStepError(); updateWizard();
    window.scrollTo({top:0,behavior:'instant'});
    if (focus) document.querySelector(`[data-panel="${step}"] h1`)?.focus({preventScroll:true});
    if (step===3) void previewSite();
    if (step===4 && poseState.viewer) requestAnimationFrame(()=>{poseState.viewer.resize();poseState.viewer.render();});
  }
  function showStepError(error) {
    if (currentStep!==error.step) showStep(error.step);
    $('step-error').textContent=error.message; $('step-error').classList.remove('hidden');
    const field=$(error.field);
    if (field) {
      if (field.closest('#advanced-params')) $('advanced-params').open=true;
      field.setAttribute('aria-invalid','true'); field.focus(); field.scrollIntoView({block:'center',behavior:'smooth'});
    }
  }
  function goToStep(step) {
    if (historicalReport || historyLoading) return;
    if (preparationBusy) return;
    if (step>currentStep && readingFiles) return showStepError({step:currentStep,field:currentStep===1?'receptor-file':'add-ligand',message:'正在读取文件…'});
    if (step>currentStep && currentStep===2 && !$('library-picker').classList.contains('hidden')) {
      if ($('library-apply').disabled) return showStepError({step:2,field:'open-library',message:'请先完成配体库加载。'});
      $('library-apply').click();
      if (!$('library-picker').classList.contains('hidden')) return;
    }
    const error=step>currentStep?window.VinaFlow.firstError(flowConfig(),step):null;
    if (error) return showStepError(error);
    showStep(step,{focus:true});
  }
  function inputsChanged() {
    clearStepError(); updateWizard();
    if (lastReport) {
      const stale=inputSignature()!==resultSignature;
      $('result-caption').textContent=stale?'上次运行结果':'本次结果';
      if (!runBusy) { $('run-status').textContent=stale?'配置已修改，需重新运行。':'任务已完成。'; $('run-status').style.color=''; }
    }
  }
  $('wizard-prev').addEventListener('click',()=>goToStep(currentStep-1));
  $('wizard-next').addEventListener('click',()=>goToStep(currentStep+1));
  document.querySelectorAll('[data-step]').forEach(button=>button.addEventListener('click',()=>goToStep(Number(button.dataset.step))));
  ['cx','cy','cz','sx','sy','sz'].forEach(id=>$(id).addEventListener('input',()=>{$('site-confirm').checked=false;syncSiteBox();inputsChanged();}));
  $('evaluation-profile').addEventListener('change',()=>{
    const profile=$('evaluation-profile').value;
    if (profile==='quick') { $('exhaustiveness').value=8; $('cpu').value=1; }
    if (profile==='standard') { $('exhaustiveness').value=32; $('cpu').value=6; }
    $('profile-note').textContent=profile==='standard'
      ? '标准评估使用 E32、CPU 6 和种子 42 / 2026 / 20261021；每个种子的分数与姿势分别保留。'
      : profile==='quick' ? '快速预览使用 E8 和当前单种子；不作为最终筛选证据。' : '参数已自定义；请记录并解释当前设置。';
    inputsChanged();
  });
  ['exhaustiveness','num_modes','energy_range','seed','cpu'].forEach(id=>$(id).addEventListener('input',()=>{ $('evaluation-profile').value='custom'; inputsChanged(); }));
  $('site-confirm').addEventListener('change',inputsChanged);

  function setRunBusy(busy) {
    runBusy = busy;
    if (busy) {
      disabledBeforeRun = Array.from(document.querySelectorAll('.panel:not([data-panel="4"]) input, .panel:not([data-panel="4"]) button, #load-demo, #run-vina')).map(el => [el,el.disabled]);
      disabledBeforeRun.forEach(([el]) => el.disabled = true);
    } else {
      disabledBeforeRun.forEach(([el,disabled]) => { if (el.isConnected) el.disabled = disabled; });
      disabledBeforeRun = [];
      $('run-vina').disabled = false;
    }
    renderLigands(); updateWizard();
  }
  function filteredCompounds() {
    const query = $('library-search').value.trim().toLowerCase();
    return (libraryCatalog?.compounds || []).filter(c => `${c.id} ${c.cid} ${c.name_zh} ${c.name_en}`.toLowerCase().includes(query));
  }
  function renderLibrary() {
    if (!libraryCatalog) return;
    const chosen = libraryCatalog.compounds.filter(c => librarySelection.has(c.id));
    $('library-count').textContent = `已选 ${chosen.length} 个 · ${chosen.reduce((n,c)=>n+c.states.length,0)} 个对接任务`;
    $('library-options').innerHTML = filteredCompounds().map(c => `<div class="library-option"><label><input type="checkbox" data-library-id="${c.id}" ${librarySelection.has(c.id)?'checked':''} ${runBusy?'disabled':''} /><span><b>${escapeHtml(c.name_zh)}</b><small>${escapeHtml(c.name_en)} · CID ${c.cid}</small></span></label><details><summary aria-label="${escapeHtml(c.name_zh)}详情">详情</summary><p>${c.states.map(x=>`${escapeHtml(x.display_name)} · 电荷 ${x.formal_charge} · ${x.chemistry_review_required?'需复核':'参考状态'}`).join('<br>')}</p><a href="${escapeHtml(c.pubchem_url)}" target="_blank" rel="noreferrer">PubChem 来源 ↗</a></details></div>`).join('') || '<div class="empty">没有匹配配体</div>';
    $('library-options').querySelectorAll('[data-library-id]').forEach(input => input.addEventListener('change',()=>{
      input.checked ? librarySelection.add(input.dataset.libraryId) : librarySelection.delete(input.dataset.libraryId);
      const selected = libraryCatalog.compounds.filter(c=>librarySelection.has(c.id));
      $('library-count').textContent = `已选 ${selected.length} 个 · ${selected.reduce((n,c)=>n+c.states.length,0)} 个对接任务`;
    }));
  }
  function closeLibrary() { $('library-picker').classList.add('hidden'); $('open-library').setAttribute('aria-expanded','false'); }
  $('open-library').addEventListener('click',async()=>{
    if (runBusy) return;
    if (!$('library-picker').classList.contains('hidden')) { closeLibrary(); return; }
    $('library-picker').classList.remove('hidden'); $('open-library').setAttribute('aria-expanded','true');
    $('library-feedback').textContent = '正在读取…'; $('library-apply').disabled = true;
    try {
      if (!libraryCatalog) libraryCatalog = await requestJson(`${API}/vina/library`);
      librarySelection = new Set(ligands.filter(x=>x.library_compound_id).map(x=>x.library_compound_id));
      $('library-policy').textContent = libraryCatalog.state_policy;
      $('library-source').textContent = `${libraryCatalog.version} · PubChem · ${libraryCatalog.compound_count} 个化合物 / ${libraryCatalog.state_count} 个参考状态`;
      $('library-search').value = ''; renderLibrary(); $('library-feedback').textContent = '';
      $('library-apply').disabled = runBusy; $('library-search').focus();
    } catch(error) { $('library-feedback').textContent = error.message; }
  });
  $('library-search').addEventListener('input',renderLibrary);
  $('library-select-all').addEventListener('click',()=>{ filteredCompounds().forEach(c=>librarySelection.add(c.id)); renderLibrary(); });
  $('library-clear').addEventListener('click',()=>{ librarySelection.clear(); renderLibrary(); });
  $('library-cancel').addEventListener('click',closeLibrary);
  $('library-apply').addEventListener('click',()=>{
    if (!libraryCatalog || runBusy) return;
    const uploaded = ligands.filter(x=>!x.library_compound_id);
    const selected = libraryCatalog.compounds.filter(c=>librarySelection.has(c.id)).map(c=>({id:`library-${c.id}`,name:c.name_zh,cid:c.cid,states:c.states,library_compound_id:c.id,library_version:libraryCatalog.version}));
    if (uploaded.length+selected.reduce((n,c)=>n+c.states.length,0)>100) { $('library-feedback').textContent='最多 100 个对接任务'; return; }
    ligands = [...uploaded,...selected]; ligandStatus = {}; renderLigands(selected.length>3); closeLibrary(); inputsChanged();
  });
  async function requestJson(url, options) {
    const response = await fetch(url, options);
    if (response.status === 401 || response.status === 403) throw new Error("登录已失效，请收起工作台并重新登录；已提交任务仍在后台运行。");
    const data = await response.json().catch(() => { throw new Error("服务返回了异常页面，请稍后重试。"); });
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : "请求失败，请检查输入或稍后重试。");
    return data;
  }
  let sourceState = null;
  let lastSourceRequest = '';
  let preparationBusy = false;
  let sourceEpoch = 0;

  function clearBox() { ['cx','cy','cz','sx','sy','sz'].forEach(id => $(id).value = ''); $('site-confirm').checked=false; syncSiteBox(); inputsChanged(); }
  function invalidatePreparation() {
    if (!sourceState) return;
    sourceState.preparationId = null;
    markReceptor(null); clearBox();
    $('prep-status').textContent = '请确认准备方案，再生成受体。';
    $('prep-downloads').replaceChildren();
  }
  function detachSource() {
    sourceEpoch += 1; sourceState = null;
    $('openfold-source').classList.add('hidden');
  }
  async function importOpenFoldSource(runId, requestId) {
    const requestKey = `${runId}:${requestId}`;
    if (lastSourceRequest === requestKey) return;
    if (preparationBusy || runBusy || readingFiles) { showError('当前任务仍在运行，请完成后再切换受体。'); return; }
    resetHistoricalResult();
    lastSourceRequest = requestKey;
    const epoch = ++sourceEpoch;
    sourceState = {runId,preparationId:null};
    $('openfold-source').classList.remove('hidden');
    $('source-title').textContent = '正在检查 OpenFold3 预测结构…';
    $('source-meta').textContent = `来源任务：${runId}`;
    $('source-extras').textContent = '';
    $('source-chains').replaceChildren(); $('source-residues').replaceChildren();
    $('prep-options').disabled = true; $('prepare-receptor').disabled = true;
    $('prep-confirm').checked = false; $('prep-pocket').value = ''; $('prep-evidence').value = '';
    markReceptor(null); clearBox(); showStep(1);
    if (!lastReport) { clearViewer(); $('pose-workbench').classList.add('hidden'); $('result').textContent = ''; }
    $('prep-downloads').replaceChildren(); $('prep-status').textContent = '正在读取链、残基与结构质量…';
    try {
      const data = await requestJson(`${API}/vina/structures/${encodeURIComponent(runId)}`);
      if (epoch !== sourceEpoch) return;
      sourceState.inspection = data;
      $('source-title').textContent = `${data.title} · OpenFold3`;
      $('source-meta').textContent = `来源任务 ${runId} · pLDDT ${data.metrics.avg_plddt?.toFixed(1) ?? '--'} · pTM ${data.metrics.ptm?.toFixed(3) ?? '--'} · 校验 ${data.source_sha256.slice(0,12)}`;
      $('source-extras').textContent = data.nonprotein.length ? `将排除的非蛋白组分：${data.nonprotein.map(x => `${x.id} ${x.name}`).join('、')}` : '结构中未检测到非蛋白组分；这不代表该蛋白在生物学上不依赖辅因子。';
      $('source-chains').innerHTML = data.chains.map(chain => `<label><input type="checkbox" name="receptor-chain" value="${escapeHtml(chain.id)}" ${data.chains.length === 1 ? 'checked' : ''} />链 ${escapeHtml(chain.id)} · ${chain.residues} aa · pLDDT ${chain.avg_plddt}</label>`).join('');
      $('source-residues').textContent = data.residues.map(r => `${r.id} ${r.name} ${r.plddt}`).join(' · ');
      const allowed = data.quality.structure_review_allowed === true && data.metrics.avg_plddt >= 70 && data.metrics.ptm >= .5;
      $('prep-options').disabled = !allowed; $('prepare-receptor').disabled = !allowed;
      $('prep-status').textContent = allowed ? '已带入原始预测结构。请选择蛋白链，填写原结构编号下的口袋残基和证据。' : '此结构尚未通过结构审查质量门，不能自动准备；请检查置信度或改用专业准备的受体。';
      updateWizard();
    } catch(error) {
      if (epoch !== sourceEpoch) return;
      $('prep-status').textContent = error.message || '预测结构读取失败';
      lastSourceRequest = '';
    }
  }
  $('prep-options').addEventListener('change', invalidatePreparation);
  $('prep-options').addEventListener('input', invalidatePreparation);
  $('prepare-receptor').addEventListener('click', async () => {
    if (!sourceState || preparationBusy || pollTimer) return;
    const options = {source_run_id:sourceState.runId,
      chains:Array.from(document.querySelectorAll('[name="receptor-chain"]:checked')).map(input => input.value),
      ph:readNumber('prep-ph'),padding:readNumber('prep-padding'),pocket_residues:$('prep-pocket').value.trim(),
      pocket_evidence:$('prep-evidence').value.trim(),confirmed:$('prep-confirm').checked};
    if (!options.chains.length || !options.confirmed || !options.pocket_residues || options.pocket_evidence.length < 8) {
      $('prep-status').textContent = '请选择链、填写口袋残基及至少 8 个字的位点证据，并确认准备方案。'; return;
    }
    const epoch = sourceEpoch;
    preparationBusy = true; updateWizard(); $('prep-options').disabled = true; $('prepare-receptor').disabled = true;
    $('load-demo').disabled = true; $('receptor-file').disabled = true; $('run-vina').disabled = true;
    markReceptor(null); clearBox();
    $('prep-status').textContent = '正在提交本机受体准备任务…';
    try {
      const created = await requestJson(`${API}/vina/receptors`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(options)});
      $('prep-status').textContent = `受体准备中：${created.run_id}\n检查口袋置信度 → 标准加氢 → Meeko PDBQT`;
      let record;
      const deadline = Date.now()+900_000;
      while (Date.now()<deadline) {
        record = await requestJson(`${API}/vina/receptors/${encodeURIComponent(created.run_id)}`);
        if (['succeeded','failed'].includes(record.status)) break;
        await new Promise(resolve => setTimeout(resolve,1400));
      }
      if (epoch !== sourceEpoch) return;
      if (record?.status !== 'succeeded') throw new Error(record?.error || `准备仍在后台执行，请稍后检查任务 ${created.run_id}`);
      const prepared = record.result;
      sourceState.preparationId = created.run_id;
      markReceptor({name:`${sourceState.inspection.title} · 已准备`,preparation_id:created.run_id});
      ['cx','cy','cz'].forEach((id,i) => $(id).value = prepared.box.center[i]);
      ['sx','sy','sz'].forEach((id,i) => $(id).value = prepared.box.size[i]);
      $('site-confirm').checked=true; inputsChanged();
      $('prep-status').textContent = `已准备 · ${prepared.residues} 残基 · ${record.runtime_seconds.toFixed(1)} 秒 · 口袋 pLDDT ${prepared.pocket_quality.mean_plddt}`;
      $('prep-downloads').innerHTML = `<a href="${artifactUrl(created.run_id,`results/vina-receptors/${created.run_id}/receptor.pdbqt`)}" download>下载受体 PDBQT</a><a href="${artifactUrl(created.run_id,`results/vina-receptors/${created.run_id}/preparation.json`)}" target="_blank" rel="noreferrer">查看准备记录</a>`;
    } catch(error) { $('prep-status').textContent = error.message || '受体准备失败'; }
    finally {
      preparationBusy = false; $('prep-options').disabled = false; $('prepare-receptor').disabled = false;
      $('load-demo').disabled = false; $('receptor-file').disabled = false; $('run-vina').disabled = false; updateWizard();
    }
  });

  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== parent) return;
    if (event.data?.type === 'vina-agent-context') {
      agentConversationId=typeof event.data.conversationId==='string'?event.data.conversationId:null;
      agentBusy=Boolean(event.data.busy); updateWizard(); return;
    }
    if (event.data?.type === 'vina-openfold-source') { void importOpenFoldSource(String(event.data.runId),event.data.requestId); return; }
    if (event.data?.type === 'vina-open-result') { void openExistingResult(String(event.data.runId),event.data.requestId); return; }
    if (event.data?.type !== 'vina-workspace-visible') return;
    requestAnimationFrame(resizeScenes);
  });
  document.addEventListener("keydown", event => {
    if (event.key==='Escape' && document.querySelector('.is-expanded')) { const site=$('site-view').classList.contains('is-expanded'); toggleExpanded(site?'site-view':'pose-workbench',site?'site-fullscreen':'pose-fullscreen'); event.stopImmediatePropagation(); return; }
    if (event.key === 'Escape' && parent !== window && !document.fullscreenElement && !document.querySelector('.is-expanded')) parent.postMessage({type:'vina-workspace-close'},location.origin);
  });
  let poseState = { report: null, vina: null, viewer: null, receptorText: "", detailById: {}, activeId: null };

  function resetHistoricalResult() {
    resultLoader.cancel(); historyLoading=false; lastResultRequest='';
    if (!historicalReport) return;
    historicalReport=null; lastReport=null; resultSignature=null;
    clearViewer(); poseState.activeId=null;
    $('pose-workbench').classList.add('hidden'); $('result').replaceChildren();
    $('result-caption').classList.add('hidden'); $('progress').classList.add('hidden');
    $('run-status').textContent='确认后开始对接。'; $('run-status').style.color='';
  }

  async function openExistingResult(runId,requestId) {
    const key=`${runId}:${requestId}`;
    if (key===lastResultRequest) return;
    if (runBusy || preparationBusy || readingFiles) { showError('当前任务仍在运行，请完成后再查看其他结果。'); return; }
    lastResultRequest=key; sourceEpoch++; historyLoading=true; historicalReport=null;
    clearViewer(); poseState.activeId=null; lastReport=null;
    $('pose-workbench').classList.add('hidden'); $('result').replaceChildren();
    $('result-caption').classList.add('hidden');
    showStep(4); showProgress('正在读取已保存结果…',0);
    $('run-status').textContent='正在打开对接结果…'; $('run-status').style.color='';
    await resultLoader.run(async signal=>{
      const report=await requestJson(`${API}/runs/${encodeURIComponent(runId)}/report`,{signal});
      const vina=report.vina || report.result?.vina;
      if (!['succeeded','partial','stopped'].includes(report.status) || !vina?.configuration?.box || !Array.isArray(vina.results)) throw new Error(report.error || '此任务没有可查看的对接结果。');
      return report;
    },report=>{
      historyLoading=false; historicalReport=report;
      showProgress(report.status==='partial'?'已结束 · 部分配体失败':'已完成',1);
      $('progress').classList.add('hidden');
      const vina=report.vina || report.result?.vina;
      const count=vina.results.filter(item=>item.status==='succeeded').length;
      $('run-status').textContent=`${report.status==='stopped'?'已停止 · ':''}${count} / ${vina.results.length} 种子任务成功${report.status==='partial'?' · 部分失败':''}`;
      renderResult(report); $('result-caption').textContent='已保存结果';
    },error=>{
      historyLoading=false; lastResultRequest=''; historicalReport=null;
      $('progress').classList.add('hidden'); showError(error.message || '结果读取失败'); updateWizard();
    });
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(reader.error || new Error("文件读取失败"));
      reader.readAsDataURL(file);
    });
  }

  function markReceptor(value) {
    siteLoader.cancel(); siteScene?.clear(); siteReceptor=null;
    receptor = value;
    $("receptor-name").textContent = value ? `${value.name}${value.bytes ? ` · ${(value.bytes / 1024).toFixed(1)} KB` : ""}` : "未选择文件";
    $("receptor-status").classList.toggle("ok", Boolean(value));
    inputsChanged();
    $("receptor-meta").textContent = value ? "已读取。提交时会检查 ATOM/HETATM 记录，并保存 SHA-256 输入摘要。" : "文件会在提交前做 ATOM/HETATM 记录检查，并写入任务 provenance。";
  }

  function renderLigands(collapseLarge = false) {
    const host = $('ligand-list');
    if (!ligands.length) { host.innerHTML = '<div class="empty">尚未选择配体</div>'; updateWizard(); return; }
    const library = ligands.filter(item=>item.library_compound_id);
    const uploaded = ligands.filter(item=>!item.library_compound_id);
    const row = item => {
      const states = item.states || [];
      const statuses = states.length ? states.map(x=>ligandStatus[`library-${x.id}`]).filter(Boolean) : [ligandStatus[item.id]].filter(Boolean);
      const status = statuses.some(x=>['failed','timed_out'].includes(x)) ? 'failed' : statuses.includes('running') ? 'running' : statuses.length && statuses.every(x=>x==='succeeded') ? 'succeeded' : '';
      return `<div class="ligand-row"><div><b>${escapeHtml(item.name)}</b><small>${item.cid?`CID ${item.cid} · ${states.length} 个对接任务`:`${(item.bytes/1024).toFixed(1)} KB · PDBQT`}${status?` · ${escapeHtml(statusLabel(status))}`:''}</small></div><button class="remove" data-remove-id="${escapeHtml(item.id)}" aria-label="移除${escapeHtml(item.name)}" ${runBusy?'disabled':''}>移除</button></div>`;
    };
    const wasOpen = host.querySelector('details')?.open;
    host.innerHTML = uploaded.map(row).join('') + (library.length ? `<details class="selected-library" ${!collapseLarge && (wasOpen || (wasOpen===undefined && library.length<=3))?'open':''}><summary>配体库 ${library.length} 个 · ${library.reduce((n,c)=>n+c.states.length,0)} 个对接任务</summary>${library.map(row).join('')}</details>`:'');
    host.querySelectorAll('[data-remove-id]').forEach(button=>button.addEventListener('click',()=>{ if (runBusy) return; ligands=ligands.filter(item=>item.id!==button.dataset.removeId); renderLigands(); inputsChanged(); }));
    updateWizard();
  }

  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[char])); }
  function readNumber(id) { return $(id).value.trim()===''?NaN:Number($(id).value); }
  function payload() {
    return { ...(agentConversationId?{conversation_id:agentConversationId}:{}), receptor: receptor.preparation_id ? {preparation_id:receptor.preparation_id} : { name: receptor.name, content_base64: receptor.content_base64 }, ligands: ligands.map((item) => item.library_compound_id ? {library_compound_id:item.library_compound_id,library_version:item.library_version} : ({ id: item.id, name: item.name, content_base64: item.content_base64 })), box: { center: [readNumber("cx"), readNumber("cy"), readNumber("cz")], size: [readNumber("sx"), readNumber("sy"), readNumber("sz")] }, params: flowConfig().params };
  }

  function showError(message) { $("run-status").textContent = message; $("run-status").style.color = "#f2a5a5"; if (!runBusy) $('progress').classList.remove('is-running'); if (currentStep!==4) { $("step-error").textContent=message; $("step-error").classList.remove("hidden"); } }
  function showProgress(text, fraction = null) {
    $("progress").classList.remove("hidden");
    $("progress").querySelector("i").style.width = `${fraction===null?42:Math.max(0,Math.min(1,fraction))*100}%`;
    $("progress").classList.toggle("is-running",fraction===null);
    $("progress").querySelector("p").textContent = text;
  }
  function artifactUrl(runId, path) { return `${API}/runs/${encodeURIComponent(runId)}/artifact/${encodeURIComponent(path).replace(/%2F/g, "/")}`; }
  function resultArtifactPath(runId, detail) {
    const output = detail?.output || `results/vina-runs/${runId}/ligands/${detail?.id || "pose"}.out.pdbqt`;
    return output.replace(/^\/+/, "");
  }
  function clearViewer() {
    poseLoader.cancel();
    // Viewer cleanup must never discard an already completed docking report.
    try { poseScene?.clear(); } catch (error) { console.warn('Vina viewer cleanup failed',error); }
    if (poseState) poseState.viewer=poseScene?.viewer || null;
  }
  function showPoseError(message) {
    clearViewer(); $('pose-loading').textContent=`三维显示暂不可用，可重试；评分与文件仍可查看。${message || ''}`;
    $('pose-loading').classList.remove('hidden'); $('pose-retry').classList.remove('hidden');
    $('pose-summary').textContent='三维加载未完成';
  }
  async function renderPose(id, mode) {
    const detail=poseState.detailById[id], score=detail?.scores?.find(item=>item.mode===mode);
    if (!detail || !score) { poseLoader.cancel(); showPoseError('未找到该姿态，请重新选择。'); return; }
    const report=poseState.report,runId=report.run_id;
    $('pose-loading').classList.remove('hidden'); $('pose-loading').textContent='正在加载姿态…';
    $('pose-retry').classList.add('hidden'); $('pose-summary').textContent='';
    await poseLoader.run(async signal=>{
      poseScene?.clear();
      const [receptorText,poseText]=await Promise.all([
        structureText(artifactUrl(runId,`results/vina-runs/${runId}/receptor.pdbqt`),signal),
        structureText(artifactUrl(runId,resultArtifactPath(runId,detail)),signal)]);
      return {receptor:V.parse(receptorText),pose:V.parse(poseText,mode)};
    },parsed=>{
      const scene=sceneFor('pose');scene.setReceptor(parsed.receptor);
      const box=report.vina?.configuration?.box || report.result?.vina?.configuration?.box;
      if (box) scene.setBox(box); scene.setPose(parsed.pose);poseState.viewer=scene.viewer;
      $('pose-summary').textContent=`${detail.name} · Mode ${mode} · ${score.affinity_kcal_mol ?? '—'} kcal/mol`;
      $('pose-loading').classList.add('hidden');
      document.querySelectorAll('[data-pose]').forEach(button=>{const active=button.dataset.pose===id;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    },error=>showPoseError(error.message || '三维姿态加载失败'));
  }
  async function openPose(id, mode=1) {
    poseState.activeId=id;
    const detail=poseState.detailById[id];
    $('pose-mode').innerHTML=(detail?.scores || []).map(score=>`<option value="${score.mode}">Mode ${score.mode} · ${score.affinity_kcal_mol} kcal/mol</option>`).join('');
    $('pose-mode').value=String(mode); $('pose-workbench').classList.remove('hidden');
    await renderPose(id,mode);
  }

  function renderResult(report) {
    const vina = report.vina || report.result?.vina;
    if (!vina) { $("result").textContent = report.error || "任务没有返回结果"; return; }
    lastReport=report; resultSignature=submittedSignature;
    $('result-caption').classList.remove('hidden'); $('result-caption').textContent='本次结果';
    const metadata = vina.provenance?.ligand_library || {};
    const details = (vina.results || []).map(item=>({...item,name:`${metadata[item.ligand_id || item.id]?.display_name || item.name}${item.seed==null?'':` · seed ${item.seed}`}`}));
    ligandStatus = Object.fromEntries(details.map(item=>[item.id,item.status])); renderLigands();
    clearViewer();
    structureCache.clear();
    poseState = {report,vina,viewer:poseScene?.viewer || null,receptorText:'',activeId:null,detailById:Object.fromEntries(details.map(item=>[item.id,item]))};
    const validPose=item=>item.status==='succeeded' && Number.isFinite(item.scores?.[0]?.affinity_kcal_mol);
    details.sort((a,b)=>(validPose(a)?a.scores[0].affinity_kcal_mol:Infinity)-(validPose(b)?b.scores[0].affinity_kcal_mol:Infinity));
    const rows = details.map(item=>`<tr><td>${escapeHtml(item.name)}${metadata[item.ligand_id || item.id]?`<small class="result-source">CID ${metadata[item.ligand_id || item.id].cid}</small>`:''}</td><td>${item.scores?.[0]?.affinity_kcal_mol ?? '—'}</td><td>${escapeHtml(statusLabel(item.status))}</td><td>${validPose(item)?`<button type="button" class="pose-mode-button" data-pose="${escapeHtml(item.id)}">查看姿态</button> <a href="${artifactUrl(report.run_id,resultArtifactPath(report.run_id,item))}" target="_blank" rel="noreferrer">PDBQT</a>`:`<details class="failure-detail"><summary>错误详情</summary><pre>${escapeHtml(item.error || '未返回有效姿态')}</pre>${item.log?`<a href="${artifactUrl(report.run_id,item.log)}" target="_blank" rel="noreferrer">运行日志</a>`:''}</details>`}</td></tr>`).join('');
    $('result').classList.remove('empty');
    const preparation = vina.provenance?.receptor_preparation;
    const sourceNote = preparation ? `<details><summary>受体准备记录</summary><pre>${escapeHtml(JSON.stringify(preparation,null,2))}</pre></details>` : '';
    const libraryNote = Object.keys(metadata).length ? `<details><summary>配体来源与参考状态</summary><pre>${escapeHtml(JSON.stringify(metadata,null,2))}</pre></details>` : '';
    const consistencyNote=(vina.top_pose_consistency || []).map(group=>group.status==='available'
      ? `<details><summary>跨种子一致性 · ${escapeHtml(group.name)}</summary><p>首位最大 RMSD ${group.max_top_pose_rmsd_angstrom.toFixed(3)} Å · 最高分跨度 ${group.top_score_range_kcal_mol.toFixed(3)} kcal/mol · 中心种子 ${group.central_top_pose_seed}</p><p>复核状态：${escapeHtml(group.review_status)}。默认打开中心姿势供复核，不按最低分自动判定正确性。</p><p>${escapeHtml(group.scientific_limit)}</p><pre>${escapeHtml(JSON.stringify(group.pairs,null,2))}</pre></details>`
      : `<details><summary>跨种子一致性分析不可用</summary><pre>${escapeHtml(group.reason || '未知原因')}</pre></details>`).join('');
    $('result').innerHTML = `<details class="field-help"><summary>ⓘ 结果含义</summary><p>${escapeHtml(vina.provenance?.scientific_limit || 'Vina 结果仅用于计算排序')}</p></details>${sourceNote}${consistencyNote}<table><thead><tr><th>配体</th><th>affinity (kcal/mol)</th><th>状态</th><th>姿态</th></tr></thead><tbody>${rows || '<tr><td colspan="4">没有配体结果</td></tr>'}</tbody></table>${libraryNote}<details><summary>参数与任务记录</summary><pre>${escapeHtml(JSON.stringify(vina.configuration,null,2))}</pre><small>${escapeHtml(report.run_id)} · ${vina.elapsed_seconds ?? '--'} 秒</small></details>`;

    $("pose-workbench").classList.add("hidden");
    $("result").querySelectorAll("[data-pose]").forEach((button) => button.addEventListener("click", () => openPose(button.dataset.pose)));
    updateWizard();
    const reviewIds=new Set((vina.top_pose_consistency || []).map(group=>group.recommended_review_task_id).filter(Boolean));
    const first=details.find(item=>validPose(item) && reviewIds.has(item.id)) || details.find(validPose);
    if (first) void openPose(first.id,first.scores[0].mode);
  }

  async function poll(runId) {
    if (polling) return;
    polling = true;
    try {
      const record = await requestJson(`${API}/vina/runs/${encodeURIComponent(runId)}`);
      const events = await requestJson(`${API}/runs/${encodeURIComponent(runId)}/events`);
      const stages = events.events || []; const latest = stages[stages.length - 1]?.payload || {};
      const progress=stages.filter(event=>event.payload?.completed!==undefined).at(-1)?.payload;
      if (record.status==='cancelling') { cancelInFlight=true; updateWizard(); }
      const ended=['succeeded','partial','failed','stopped'].includes(record.status);
      showProgress(progress?`已结束 ${progress.completed} / ${progress.total} 个对接任务${progress.failed?` · 失败 ${progress.failed}`:''}`:latest.name || latest.stage || record.current_stage || "Vina 运行中",ended && record.status!=='stopped'?1:progress?.total?progress.completed/progress.total:ended?0:null);
      if (["succeeded", "partial", "failed", "stopped"].includes(record.status)) {
        const report = record.status === 'failed' ? null : await requestJson(`${API}/runs/${encodeURIComponent(runId)}/report`);
        clearInterval(pollTimer); pollTimer = null; setRunBusy(false);
        if (record.status === "failed") { showProgress('任务失败',1); showError(record.error || "Vina 任务失败"); return; }
        $("run-status").textContent = record.status === "stopped" ? "已停止，已完成的结果已保留。" : record.status === "partial" ? "任务完成，但部分配体失败，请检查日志。" : "任务完成，可查看 pose、affinity 和日志。";
        $("run-status").style.color = ""; renderResult(report);
      }
    } catch (error) { showError(error.message || "无法读取任务状态"); }
    finally { polling = false; }
  }

  async function run() {
    if (runBusy) {
      if (!activeRunId || cancelInFlight) return;
      cancelInFlight=true; updateWizard();
      try { await requestJson(`${API}/runs/${encodeURIComponent(activeRunId)}/cancel`,{method:'POST'}); }
      catch(error) { cancelInFlight=false; showError(error.message || '停止请求未送达，请重试。'); updateWizard(); }
      return;
    }
    if (historicalReport) { resetHistoricalResult(); showStep(1,{focus:true}); return; }
    if (runBusy || preparationBusy || readingFiles || agentBusy) return;
    const error=window.VinaFlow.firstError(flowConfig());
    if (error) return showStepError(error);
    activeRunId=null; cancelInFlight=false;
    submittedSignature=inputSignature(); showStep(4);
    if (lastReport) $('result-caption').textContent='上次运行结果';
    ligandStatus = Object.fromEntries(ligands.flatMap(item => item.states ? item.states.map(x=>[`library-${x.id}`,"running"]) : [[item.id,"running"]])); closeLibrary(); setRunBusy(true);
    $("run-vina").disabled = true; $("run-status").style.color = ""; $("run-status").textContent = "正在提交输入检查…"; showProgress("提交标准 Vina 任务");
    try {
      const data = await requestJson(`${API}/vina/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({...payload(),request_id:crypto.randomUUID()}) });
      activeRunId=data.run_id; updateWizard();
      if (parent!==window) parent.postMessage({type:'vina-run-submitted',runId:data.run_id,conversationId:data.conversation_id},location.origin);
      $("run-status").textContent = `任务已提交：${data.run_id}`; pollTimer = setInterval(() => poll(data.run_id), 1400); await poll(data.run_id);
    } catch (error) { ligandStatus = {}; setRunBusy(false); showError(error.message || "Vina 任务提交失败"); }
  }

  async function loadDemo() {
    if (runBusy || preparationBusy || readingFiles) return;
    readingFiles=true; updateWizard();
    $("load-demo").disabled = true; $("load-demo").textContent = "加载中…";
    try {
      const data = await requestJson(`${API}/vina/demo`);
      detachSource();
      receptor = { ...data.receptor, bytes: Math.round(data.receptor.content_base64.length * .75) }; ligands = data.ligands.map((item) => ({ ...item, bytes: Math.round(item.content_base64.length * .75) }));
      ["cx","cy","cz"].forEach((id, i) => $(id).value = data.box.center[i]); ["sx","sy","sz"].forEach((id, i) => $(id).value = data.box.size[i]);
      Object.entries(data.params).forEach(([key, value]) => { if ($(key)) $(key).value = value; }); $('site-confirm').checked=true; markReceptor(receptor); renderLigands(); inputsChanged();
    } catch (error) { showError(error.message || "示例加载失败"); } finally { readingFiles=false; $("load-demo").disabled = false; $("load-demo").textContent = "加载示例"; updateWizard(); }
  }

  $("pose-mode").addEventListener("change", () => { if (poseState.activeId) renderPose(poseState.activeId, Number($("pose-mode").value)); });
  $('pose-reset').addEventListener('click',()=>poseScene?.whole());
  $('pose-pocket').addEventListener('click',()=>poseScene?.focusPocket());
  $('pose-retry').addEventListener('click',()=>{if(poseState.activeId)void renderPose(poseState.activeId,Number($('pose-mode').value));});
  $('site-retry').addEventListener('click',()=>void previewSite());
  $('site-whole').addEventListener('click',()=>siteScene?.whole());
  $('site-pocket').addEventListener('click',()=>siteScene?.focusPocket());
  $('pose-fullscreen').addEventListener('click',()=>toggleExpanded('pose-workbench','pose-fullscreen'));
  $('site-fullscreen').addEventListener('click',()=>toggleExpanded('site-view','site-fullscreen'));
  $('receptor-file').addEventListener('change',async(event)=>{
    const file=event.target.files?.[0]; if (!file || runBusy || preparationBusy || readingFiles) return;
    detachSource(); markReceptor(null); clearBox(); readingFiles=true; updateWizard();
    try {
      if (file.size>25*1024*1024) throw new Error('受体文件不能超过 25 MB。');
      const content_base64=await fileToBase64(file);
      if (!/^(ATOM  |HETATM)/m.test(atob(content_base64))) throw new Error('受体未检测到 ATOM/HETATM 记录。');
      markReceptor({name:file.name,bytes:file.size,content_base64});
    } catch(error) { showStepError({step:1,field:'receptor-file',message:error.message}); }
    finally { readingFiles=false; updateWizard(); }
  });
  $('add-ligand').addEventListener('click',()=>{
    if (runBusy || readingFiles) return;
    $('ligand-file').value=''; $('ligand-file').click();
  });
  $('ligand-file').addEventListener('change',async()=>{
    if (readingFiles || runBusy) return;
    const input=$('ligand-file');
    readingFiles=true; updateWizard();
    try {
      const files=Array.from(input.files || []);
      if (files.some(file=>file.size>8*1024*1024)) throw new Error('单个配体文件不能超过 8 MB。');
      const count=ligands.reduce((n,x)=>n+(x.states?.length || 1),0);
      if (count+files.length>100) throw new Error('最多 100 个对接任务');
      const additions=await Promise.all(files.map(async(file,i)=>({id:`upload-${Date.now()}-${i}`,name:file.name,bytes:file.size,content_base64:await fileToBase64(file)})));
      if (runBusy) return;
      ligands.push(...additions); ligandStatus={}; renderLigands(); inputsChanged();
    } catch(error) { showError(error.message); }
    finally { readingFiles=false; updateWizard(); }
  });
  $("load-demo").addEventListener("click", loadDemo); $("run-vina").addEventListener("click", run); renderLigands(); showStep(1);
})();
