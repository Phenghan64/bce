(() => {
const panel = document.querySelector('#pymol-comparison');
const choice = document.querySelector('#choice');
panel.innerHTML = `
  <h2>PyMOL 骨架叠合</h2>
  <p><strong style="color:#73b8e8">蓝色 · RFD3 设计骨架</strong>　<strong style="color:#ffab58">橙色 · OpenFold3 回折</strong></p>
  <p data-metrics role="status"></p>
  <img data-image alt="设计与预测主链的 PyMOL 叠合图" width="1200" height="850" style="display:block;width:min(100%,820px);height:auto">
  <div data-canvas hidden style="width:min(100%,820px);height:400px;position:relative"></div>
  <p><button type="button" data-toggle>交互旋转</button>　<a data-png download>下载 PNG</a>　<a data-pse download>下载 PyMOL 会话</a>　<a data-json download>分析数据</a></p>
  <small>两条主链按 48 个对应原子叠合。首尾 C–N 距离描述预测结构的几何关系，成键情况仍需独立判断。</small>`;
const find = name => panel.querySelector('[data-' + name + ']');
let revision = 0;
let viewer;
async function read(url, json=false) {
  const response = await fetch(url);
  if (!response.ok) throw Error(response.status);
  return json ? response.json() : response.text();
}
function showImage() {
  find('image').hidden = false;
  find('image').style.display = 'block';
  find('canvas').hidden = true;
  find('toggle').textContent = '交互旋转';
}
async function update() {
  const current = ++revision;
  const base = 'seed_' + choice.value + '/pymol/';
  showImage();
  find('toggle').disabled = false;
  find('image').src = base + 'overlay.png';
  for (const [label,file] of [['png','overlay.png'],['pse','comparison.pse'],['json','comparison.json']]) find(label).href = base+file;
  const metrics = find('metrics');
  metrics.textContent = '读取比较结果…';
  try {
    const result = await read(base+'comparison.json',true);
    if (current === revision) metrics.textContent = '种子 '+choice.value+'　·　主链 RMSD '+result.rmsd_A.toFixed(2)+' Å　·　首尾 C–N '+result.terminal_CN_A.toFixed(2)+' Å';
  } catch { if (current === revision) metrics.textContent = '分析数据加载失败。'; }
}
find('toggle').onclick = async () => {
  if (!find('canvas').hidden) { showImage(); return; }
  const current = revision;
  const base = 'seed_' + choice.value + '/pymol/';
  find('toggle').disabled = true;
  try {
    const structures = await Promise.all(['design','prediction'].map(name=>read(base+name+'.pdb')));
    if (current !== revision) return;
    find('canvas').hidden = false;
    viewer ??= $3Dmol.createViewer(find('canvas'), {backgroundColor:'white'});
    viewer.removeAllModels();
    structures.forEach((pdb,i) => {
      const model = viewer.addModel(pdb,'pdb');
      model.setStyle({}, {});
      model.setStyle({atom:['N','CA','C','O']},{stick:{color:i?'#f28a25':'#1769a0',radius:0.13}});
    });
    viewer.resize(); viewer.zoomTo({atom:['N','CA','C','O']}); viewer.render();
    find('image').style.display = 'none';
    find('toggle').textContent = '查看 PyMOL 渲染图';
  } catch {
    if (current === revision) { showImage(); find('metrics').append('　交互视图加载失败，可继续查看静态图。'); }
  } finally { if (current === revision) find('toggle').disabled = false; }
};
choice.addEventListener('change', update);
update();
})();
