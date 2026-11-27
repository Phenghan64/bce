export type Viewer = {
  addModel: (data: string, format: string) => { selectedAtoms: (sel: object) => unknown[] };
  setStyle: (sel: object, style: object) => void;
  zoomTo: () => void; render: () => void; clear: () => void; resize: () => void;
};
type Mol = { createViewer: (element: HTMLElement, config: object) => Viewer };
let library: Promise<Mol> | undefined;
export function loadViewer() {
  if (!library) library = new Promise<Mol>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = import.meta.env.BASE_URL + '3Dmol-min.js';
    script.onload = () => {
      const mol = (window as Window & { $3Dmol?: Mol }).$3Dmol;
      if (mol) resolve(mol);
      else { library = undefined; reject(Error('查看器初始化失败')); }
    };
    script.onerror = () => { library = undefined; script.remove(); reject(Error('查看器加载失败')); };
    document.head.append(script);
  });
  return library;
}

