import {createRoot} from 'react-dom/client';
import StructureViewerPreview from './components/StructureViewerPreview';
import './index.css';

const params = new URLSearchParams(location.search);
const candidate = params.get('candidate') ?? '';
const seed = params.get('seed') ?? '';
const root = createRoot(document.getElementById('root')!);
if (params.get('run') === 'openfold-p00289') {
  root.render(<StructureViewerPreview manifestUrl={new URL('openfold-p00289/manifest.json', location.href).href} onClose={() => location.assign('./#session/openfold-p00289')} />);
} else if (/^candidate0[1-4]$/.test(candidate) && ['42','43','44'].includes(seed)) {
  const manifest = new URL(`foundry-cyclic12/${candidate}/seed_${seed}/manifest.json`, location.href);
  root.render(<StructureViewerPreview manifestUrl={manifest.href} />);
} else {
  root.render(<p>请选择有效的候选与随机种子。</p>);
}
